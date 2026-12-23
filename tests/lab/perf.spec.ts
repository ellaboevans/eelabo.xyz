import { expect, test, type Page } from "@playwright/test";
import zlib from "node:zlib";
import { skipOnPhones, chooseView, opened, openLab, record, settle, stations, stationTitles, views3D } from "./helpers";

/**
 * Performance. What can be measured in a headless browser is measured here:
 * how much JavaScript each view downloads, how the classic page loads, how much
 * each station asks the GPU to draw, that the canvas goes quiet when nothing
 * moves, and that nothing leaks across mode switches. Frame rates on real
 * hardware can't be measured here (these browsers draw with a software
 * renderer or a desktop GPU), and docs/lab/perf.md says so.
 */

type Lab = {
  tier: string;
  drawCalls: number;
  triangles: number;
  frames: number;
  fps: number | null;
  gpu: { geometries: number; textures: number };
  profile: (n?: number) => { drawCalls: number; triangles: number; msPerFrame: number };
};
const lab = <T>(page: Page, read: (l: Lab) => T) => page.evaluate(`(${read})(window._lab)`) as Promise<T>;

/** Budgets. A station over budget fails the suite. */
const BUDGET = {
  /** Draw calls and triangles for one frame of one station, in any mode. */
  drawCalls: 130,
  triangles: 80_000,
  /** JavaScript (gzip) the classic page needs before it is usable, and the most any 3D view adds. */
  classicJsKb: 260,
  threeDJsKb: 520,
  /** Layout shift on the classic page. */
  cls: 0.1,
};

function trackScripts(page: Page) {
  const seen = new Map<string, number>();
  const external = new Set<string>();
  page.on("response", async (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith("http") && url.hostname !== "localhost") external.add(url.hostname);
    if (!url.pathname.endsWith(".js")) return;
    try {
      seen.set(url.pathname, zlib.gzipSync(await r.body()).length);
    } catch {
      // A response the page dropped (navigation): not counted.
    }
  });
  return { kb: () => Math.round(Array.from(seen.values()).reduce((a, b) => a + b, 0) / 1024), count: () => seen.size, external };
}

test("P1 what each view downloads, and that nothing is fetched from another site", async ({ page }, info) => {
  skipOnPhones(info);
  test.setTimeout(720_000);
  const scripts = trackScripts(page);
  await openLab(page, "classic");
  await page.waitForLoadState("networkidle");
  const classic = { kb: scripts.kb(), files: scripts.count() };

  await page.getByRole("button", { name: "Explore the lab in 3D" }).click();
  await expect(page.locator(".lab-3d-shell")).toBeVisible({ timeout: 120_000 });
  await opened(page);
  await settle(page, 1500);
  const tour = { kb: scripts.kb(), files: scripts.count() };
  await chooseView(page, "Walk");
  await settle(page, 1500);
  const walk = { kb: scripts.kb(), files: scripts.count() };
  await chooseView(page, "VR Preview");
  await settle(page, 3000);
  const preview = { kb: scripts.kb(), files: scripts.count() };

  const result = {
    gzipKb: { classic: classic.kb, tourAdds: tour.kb - classic.kb, walkAdds: walk.kb - tour.kb, previewAdds: preview.kb - walk.kb, everything: preview.kb },
    files: { classic: classic.files, tour: tour.files, walk: walk.files, preview: preview.files },
    otherSites: Array.from(scripts.external),
  };
  record(info, "perf", "P1-download", result);
  expect(result.otherSites).toEqual([]);
  expect(classic.kb).toBeLessThanOrEqual(BUDGET.classicJsKb);
  expect(preview.kb - classic.kb).toBeLessThanOrEqual(BUDGET.threeDJsKb);
});

test("P2 the classic page: paint, layout shift and time blocked", async ({ page }, info) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __vitals: { lcp: number; cls: number; longTasks: number; blocked: number } };
    w.__vitals = { lcp: 0, cls: 0, longTasks: 0, blocked: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__vitals.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__vitals.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          w.__vitals.longTasks += 1;
          w.__vitals.blocked += Math.max(0, e.duration - 50);
        }
      }).observe({ type: "longtask", buffered: true });
    } catch {
      // An engine without these entry types reports zeros, marked as not measured below.
    }
  });
  await openLab(page, "classic");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  const vitals = await page.evaluate(() => {
    const w = window as unknown as { __vitals: { lcp: number; cls: number; longTasks: number; blocked: number } };
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
    const supported = (PerformanceObserver.supportedEntryTypes ?? []) as string[];
    return {
      ttfbMs: nav ? Math.round(nav.responseStart) : null,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      fcpMs: fcp === null ? null : Math.round(fcp),
      lcpMs: supported.includes("largest-contentful-paint") ? Math.round(w.__vitals.lcp) : null,
      cls: supported.includes("layout-shift") ? Math.round(w.__vitals.cls * 1000) / 1000 : null,
      longTasks: supported.includes("longtask") ? w.__vitals.longTasks : null,
      blockedMs: supported.includes("longtask") ? Math.round(w.__vitals.blocked) : null,
    };
  });
  record(info, "perf", "P2-classic-load", vitals);
  if (vitals.cls !== null) expect(vitals.cls).toBeLessThanOrEqual(BUDGET.cls);
});

for (const view of views3D) {
  test(`P3 ${view}: what each station draws, within budget, and an idle canvas draws nothing`, async ({ page }, info) => {
    test.setTimeout(900_000);
    await openLab(page, view, "foyer");
    const rows: Record<string, { drawCalls: number; triangles: number; idle: boolean }> = {};
    for (const id of stations) {
      if (id !== "foyer") {
        await page.locator(`.lab-3d nav[aria-label="Lab stations"] a[href="?at=${id}"]`).click();
        await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[id]);
      }
      // Let the arrival, the tier reading and any exhibit motion finish.
      await settle(page, 1200);
      const frame = await lab(page, (l) => l.profile(8));
      // Idle: after the last motion, no frame is drawn for a second and a half.
      const idle = await page.evaluate(async () => {
        const l = (window as unknown as { _lab: { frames: number } })._lab;
        const settleBy = performance.now() + 12_000;
        let before = l.frames;
        let quietSince = performance.now();
        while (performance.now() < settleBy) {
          await new Promise((r) => setTimeout(r, 250));
          if (l.frames !== before) {
            before = l.frames;
            quietSince = performance.now();
          } else if (performance.now() - quietSince >= 1500) return true;
        }
        return false;
      });
      rows[id] = { drawCalls: Math.round(frame.drawCalls), triangles: Math.round(frame.triangles), idle };
    }
    const tier = await lab(page, (l) => l.tier);
    record(info, "perf", `P3-${view}`, { tier, stations: rows });
    for (const [id, r] of Object.entries(rows)) {
      expect(r.drawCalls, `${view} · ${id}: draw calls`).toBeLessThanOrEqual(BUDGET.drawCalls);
      expect(r.triangles, `${view} · ${id}: triangles`).toBeLessThanOrEqual(BUDGET.triangles);
      // The orthography turntables turn for as long as you are at that station, by design.
      if (!(id === "orthography")) expect(r.idle, `${view} · ${id}: the canvas goes idle`).toBe(true);
    }
  });
}

test("P4 nothing leaks: GPU resources and memory are steady across stations and mode switches", async ({ page }, info) => {
  test.setTimeout(1800_000);
  // With Reduce Motion the camera cuts between stations instead of gliding past the ones in between.
  // A glide draws whichever labels it happens to pass, a few more each lap, which looks like slow
  // growth; cutting makes every lap draw exactly the same things, so any growth is a leak.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openLab(page, "tour", "foyer");
  const lap = async () => {
    for (const label of ["Walk", "VR Preview", "Tour"] as const) {
      await chooseView(page, label);
      await settle(page, 500);
      for (const id of ["token-tax", "lexicon", "archive", "foyer"] as const) {
        await page.locator(`.lab-3d nav[aria-label="Lab stations"] a[href="?at=${id}"]`).click();
        await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[id]);
        await settle(page, 350);
      }
    }
    await settle(page, 800);
    return page.evaluate(() => {
      const l = (window as unknown as { _lab: { gpu: { geometries: number; textures: number } } })._lab;
      const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return { ...l.gpu, heapMb: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null, canvases: document.querySelectorAll("canvas").length };
    });
  };
  // The first lap or two create things lazily (a label's geometry is made the first time it is drawn).
  // After that every lap is identical, so the last two must add nothing.
  const laps = [];
  // LAB_LAPS runs more, to watch a count that is slow to level off.
  const count = Math.max(6, Number(process.env.LAB_LAPS) || 6);
  for (let i = 0; i < count; i++) laps.push(await lap());
  record(info, "perf", "P4-leaks", { laps });
  const [fourth, , sixth] = laps.slice(-3);
  expect(sixth.geometries - fourth.geometries, `geometries added by the last two laps (${laps.map((l) => l.geometries).join(", ")})`).toBe(0);
  expect(sixth.textures, "textures on the GPU").toBeLessThanOrEqual(fourth.textures);
  expect(sixth.canvases).toBe(laps[0].canvases);
  if (sixth.heapMb !== null && fourth.heapMb !== null) expect(sixth.heapMb - fourth.heapMb, "heap growth over the last two laps, MB").toBeLessThanOrEqual(5);
});
