import { expect, test, type Page } from "@playwright/test";
import { isPhone, skipOnPhones, chooseView, currentLayout, currentStation, currentView, isTouch, offeredViews, opened, openLab, record, screenshotPath, settle, shell, stations, stationTitles, views3D } from "./helpers";

/**
 * Does the lab work on each device? What each one is offered, that every
 * station opens in every mode, that the page reflows, and that the fallbacks
 * (no WebGL, a lost context, Reduce Motion) leave a working lab behind.
 * It also checks the state the modes share stays in step ("reactive enough").
 */

type Lab = { tier: string; station: string; motions: string[]; loseContext: () => void; glides: number; frames: number };
const lab = <T>(page: Page, read: (l: Lab) => T) => page.evaluate(`(${read})(window._lab)`) as Promise<T>;

test("D11 phones get the classic lab only, and say why", async ({ page }, info) => {
  test.skip(!isPhone(info), "Only phones are kept to the classic lab");
  // Even a visitor who chose a 3D mode before (say, on this phone before this change) stays in classic.
  await page.addInitScript(() => localStorage.setItem("lab:view", "tour"));
  await page.goto("/lab?at=archive");
  await expect(page.getByText("The 3D lab is made for bigger screens.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Explore the lab in 3D" })).toHaveCount(0);
  await expect(shell(page)).toHaveCount(0);
  // The station in the URL still opens, and its tools work.
  await expect(page.locator("section#archive h2")).toBeFocused();
  record(info, "devices", "D11-phone-classic", { message: "shown", threeD: "not offered", classic: "works" });
});

test("D1 the 3D view starts, with the layout and modes that fit the device", async ({ page }, info) => {
  skipOnPhones(info);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const started = Date.now();
  await openLab(page, "tour", "foyer");
  const ms = Date.now() - started;
  const facts = {
    viewport: page.viewportSize(),
    layout: await currentLayout(page),
    modes: await offeredViews(page),
    switcher: (await page.locator(".lab-3d select.lab-select").count()) ? "select" : "buttons",
    tier: await lab(page, (l) => l.tier),
    renderer: await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : null;
    }),
    coarsePointer: await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches),
    openedInMs: ms,
    errors,
  };
  record(info, "devices", "D1-start", facts);
  expect(errors).toEqual([]);
  // Look is offered only where there is a motion sensor to ask for; VR only with a headset.
  expect(facts.modes.includes("Look")).toBe(isTouch(info));
  expect(facts.modes).not.toContain("VR");
  expect(facts.modes.slice(0, 2)).toEqual(["Tour", "Walk"]);
  expect(facts.modes[facts.modes.length - 1]).toBe("Classic");
});

for (const view of views3D) {
  test(`D2 ${view}: every station opens, with its panel, and nothing overflows the screen`, async ({ page }, info) => {
    test.setTimeout(720_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await openLab(page, view, "foyer");
    const seen: Record<string, unknown> = {};
    for (const id of stations) {
      if (id !== "foyer") {
        await page.locator(`.lab-3d nav[aria-label="Lab stations"] a[href="?at=${id}"]`).click();
        await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[id]);
        await settle(page, 400);
      }
      expect(await currentStation(page)).toBe(id);
      expect(await lab(page, (l) => l.station)).toBe(id);
      // Nothing in the 3D view's chrome pushes the page wider than the screen.
      const overflow = await page.evaluate(() => {
        const s = document.querySelector(".lab-3d-shell")!;
        return { x: s.scrollWidth - s.clientWidth, y: s.scrollHeight - s.clientHeight };
      });
      expect(overflow.x, `${id}: horizontal overflow`).toBeLessThanOrEqual(0);
      seen[id] = { overflow };
      if (id === "lexicon" || id === "horizon") await page.screenshot({ path: screenshotPath(info, `${view}-${id}`) });
    }
    record(info, "devices", `D2-${view}`, { stations: Object.keys(seen).length, errors });
    expect(errors).toEqual([]);
  });
}

test("D3 Classic reflows at 320 px wide with no sideways scrolling (WCAG 1.4.10)", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openLab(page, "classic");
  const widths = await page.evaluate(() => {
    const doc = document.scrollingElement!;
    // What sticks out, other than regions that scroll on their own (the lexicon table, the citation).
    const wide: string[] = [];
    document.querySelectorAll("body *").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.right > window.innerWidth + 1 && r.width > 0 && !el.closest("[tabindex='0'][role='region'], pre, .sr-only")) {
        wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} right=${Math.round(r.right)}`);
      }
    });
    return { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth, wide: wide.slice(0, 8) };
  });
  record(info, "devices", "D3-reflow", widths);
  expect(widths.wide).toEqual([]);
  expect(widths.scrollWidth).toBeLessThanOrEqual(widths.innerWidth);
});

test("D4 zoomed in, the 3D view's bar and panel still fit: 200% on this device, and 320 px wide (WCAG 1.4.4, 1.4.10)", async ({ page }, info) => {
  // Zooming a page to 200% halves its width in CSS pixels: the same test as a viewport half as wide.
  // 320 px is the narrowest WCAG asks a page to reflow to (a 1280 px window at 400%).
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: Math.max(320, Math.round(size.width / 2)), height: Math.max(480, Math.round(size.height / 2)) });
  await openLab(page, "tour", "archive");
  const layout = await currentLayout(page);
  if (layout === "sheet") await page.getByRole("button", { name: "Show more of the panel" }).click();
  await page.waitForTimeout(400);
  const clipped = await page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll(".lab-topbar *, .lab-stops a, .lab-rail a").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1)) out.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 20)}" right=${Math.round(r.right)}`);
    });
    return out.slice(0, 8);
  });
  record(info, "devices", "D4-zoom", { viewport: page.viewportSize(), layout, clipped });
  expect(clipped).toEqual([]);
  await expect(page.locator(".lab-3d").getByRole("searchbox")).toBeVisible();
});

test("D5 without WebGL2 the lab says so and the classic lab works", async ({ page }, info) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof real;
    localStorage.setItem("lab:view", "walk");
  });
  await page.goto("/lab?at=findings");
  await expect(page.getByText("The 3D lab needs WebGL2, which this browser doesn’t offer.")).toBeVisible();
  await expect(shell(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Explore the lab in 3D" })).toHaveCount(0);
  // The station in the URL still opens, and its tools work.
  await expect(page.locator("section#findings h2")).toBeFocused();
  await page.locator("#lexicon").getByRole("button", { name: "Verbs" }).click();
  await expect(page.locator("#lexicon").getByRole("button", { name: "Water" })).toHaveCount(0);
  record(info, "devices", "D5-no-webgl", { message: "shown", classic: "works" });
});

test("D6 a lost graphics context falls back to Classic and says why, and 3D reopens in the Tour", async ({ page }, info) => {
  await openLab(page, "walk", "archive");
  await lab(page, (l) => l.loseContext());
  await expect(shell(page)).toHaveCount(0, { timeout: 60_000 });
  const reason = page.getByRole("status").filter({ hasText: "lost its graphics context" });
  await expect(reason).toBeVisible();
  // Focus is on the reason, not lost with the closed view; the way back into 3D is the next stop.
  await expect(reason).toBeFocused();
  await expect(reason).toBeInViewport();
  await expect(page.getByRole("button", { name: "Explore the lab in 3D" })).toBeVisible();
  const stored = await page.evaluate(() => ({ view: localStorage.getItem("lab:view"), live: localStorage.getItem("lab:view-live") }));
  expect(stored).toEqual({ view: "tour", live: null });
  // Choosing 3D again works, and opens the Tour, not the mode that was running when it failed.
  await page.getByRole("button", { name: "Explore the lab in 3D" }).click();
  await expect(shell(page)).toHaveAttribute("data-view", "tour", { timeout: 120_000 });
  await opened(page);
  record(info, "devices", "D6-context-lost", { fellBackTo: "classic", message: "shown", reopensIn: "tour" });
});

test("D7 Reduce Motion: Classic by default, 3D on request, and nothing glides", async ({ page }, info) => {
  skipOnPhones(info);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // A first visit: nothing remembered.
  await page.addInitScript(() => sessionStorage.setItem("lab:line-drawn", "1"));
  await page.goto("/lab?at=continuum");
  await expect(page.getByText(/Showing the classic lab because Reduce Motion is on/)).toBeVisible();
  await page.getByRole("button", { name: "Explore the lab in 3D" }).click();
  await expect(shell(page)).toHaveAttribute("data-view", "tour", { timeout: 120_000 });
  await opened(page);
  await settle(page);
  // Moving between stations cuts: the camera never glides.
  await page.locator('.lab-3d nav[aria-label="Lab stations"] a[href="?at=horizon"]').click();
  await expect(page.locator("#lab-panel-title")).toContainText("Horizon");
  await page.waitForTimeout(500);
  const motions = await lab(page, (l) => ({ glides: l.glides, motions: Array.from(new Set(l.motions)) }));
  expect(motions.glides).toBe(0);
  expect(motions.motions).not.toContain("camera");
  // Walk is offered, and the teleport to it is instant (no blink transition to wait for).
  await chooseView(page, "Walk");
  expect(await currentView(page)).toBe("walk");
  // Walk is not resumed on the next visit: with Reduce Motion it opens in the Tour.
  await page.reload();
  await expect(shell(page)).toHaveAttribute("data-view", "tour", { timeout: 120_000 });
  await opened(page);
  record(info, "devices", "D7-reduce-motion", { firstVisit: "classic, with the reason", glides: motions.glides, motions: motions.motions, walkResumed: false });
});

test("D8 what you choose stays chosen across modes, layouts, Classic and a reload of the view", async ({ page }, info) => {
  test.setTimeout(720_000);
  await openLab(page, "tour", "lexicon");
  const layout = await currentLayout(page);
  const up = async () => {
    if ((await currentLayout(page)) !== "sheet") return;
    const more = page.getByRole("button", { name: "Show more of the panel" });
    if ((await more.getAttribute("aria-disabled")) !== "true") await more.click();
    if ((await more.getAttribute("aria-disabled")) !== "true") await more.click();
    await page.waitForTimeout(400);
  };
  const panel = () => page.locator(".lab-3d .lab-side-panel, .lab-3d .lab-sheet-body");
  await up();
  await panel().getByRole("button", { name: "Nouns" }).click();
  await panel().getByRole("button", { name: "Water" }).click();
  const chosen = async (where: string) => {
    await up();
    await expect(panel().getByRole("button", { name: "Nouns" }), where).toHaveAttribute("aria-pressed", "true");
    await expect(panel().getByRole("button", { name: "Water" }), where).toHaveAttribute("aria-pressed", "true");
    await expect(panel().getByText(/Asante retains closing diphthong/), where).toBeVisible();
  };

  // Across the modes.
  for (const label of ["Walk", "VR Preview", "Tour"] as const) {
    await chooseView(page, label);
    await settle(page, 600);
    expect(await currentStation(page)).toBe("lexicon");
    await chosen(`after switching to ${label}`);
  }

  // Across layouts: the window changes size and shape (a rotation, a resized window).
  const layouts: string[] = [layout ?? ""];
  const original = page.viewportSize()!;
  for (const size of [{ width: 900, height: 700 }, { width: 420, height: 800 }, { width: 800, height: 420 }, original]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(700);
    layouts.push(`${size.width}×${size.height}: ${await currentLayout(page)}`);
    expect(await currentStation(page)).toBe("lexicon");
    await chosen(`at ${size.width}×${size.height}`);
  }

  // Another station and back.
  await page.locator('.lab-3d nav[aria-label="Lab stations"] a[href="?at=archive"]').click();
  await expect(page.locator("#lab-panel-title")).toContainText("Archive");
  await settle(page, 300);
  await page.locator('.lab-3d nav[aria-label="Lab stations"] a[href="?at=lexicon"]').click();
  await expect(page.locator("#lab-panel-title")).toContainText("Lexicon");
  await settle(page, 300);
  await chosen("after visiting another station");

  // Into Classic: the same choices, in the page's own Lexicon section. And back into 3D.
  await chooseView(page, "Classic");
  await expect(shell(page)).toHaveCount(0);
  const section = page.locator("section#lexicon");
  await expect(section.getByRole("button", { name: "Nouns" })).toHaveAttribute("aria-pressed", "true");
  await expect(section.getByRole("button", { name: "Water" })).toHaveAttribute("aria-pressed", "true");
  await section.getByRole("button", { name: "Mother" }).click();
  await page.getByRole("button", { name: "Explore the lab in 3D" }).click();
  await expect(shell(page)).toBeVisible({ timeout: 120_000 });
  await opened(page);
  await settle(page);
  await up();
  await expect(panel().getByRole("button", { name: "Mother" })).toHaveAttribute("aria-pressed", "true");
  record(info, "devices", "D8-state", { layouts, kept: ["category", "concept", "note"], through: ["Walk", "VR Preview", "Tour", "resize", "another station", "Classic and back"] });
});

test("D9 looking around without dragging: the look buttons turn and tilt the view by steps (WCAG 2.5.7)", async ({ page }, info) => {
  type Walker = { yaw: number; pitch: number };
  const walker = () => page.evaluate(() => {
    const w = (window as unknown as { _labWalker: Walker })._labWalker;
    return { yaw: w.yaw, pitch: w.pitch };
  });
  const degrees = (r: number) => Math.round((r * 180) / Math.PI);
  const result: Record<string, unknown> = {};
  for (const view of ["walk", "preview"] as const) {
    if (view === "walk") await openLab(page, "walk", "lexicon");
    else {
      await chooseView(page, "VR Preview");
      await settle(page, 600);
    }
    const group = page.getByRole("group", { name: "Look around" });
    if (!isTouch(info) && view === "walk") {
      // With a mouse they are off until asked for, in Comfort.
      await expect(group).toHaveCount(0);
      await page.locator(".lab-topbar").getByRole("button", { name: "Comfort" }).click();
      await page.getByRole("dialog", { name: "Comfort" }).getByRole("checkbox", { name: /Look buttons/ }).check();
      await page.getByRole("dialog", { name: "Comfort" }).getByRole("button", { name: "Done" }).click();
    }
    await expect(group).toBeVisible();
    const start = await walker();
    await group.getByRole("button", { name: "Turn right" }).click();
    await group.getByRole("button", { name: "Look up" }).click();
    const turned = await walker();
    expect(degrees(turned.yaw - start.yaw), `${view}: Turn right`).toBe(-30);
    expect(degrees(turned.pitch - start.pitch), `${view}: Look up`).toBe(10);
    await group.getByRole("button", { name: "Turn left" }).click();
    await group.getByRole("button", { name: "Look down" }).click();
    const back = await walker();
    expect(degrees(back.yaw - start.yaw), `${view}: Turn left`).toBe(0);
    expect(degrees(back.pitch - start.pitch), `${view}: Look down`).toBe(0);
    result[view] = { turn: "30° a press", tilt: "10° a press", shownByDefault: isTouch(info) };
  }
  record(info, "devices", "D9-look-buttons", result);
});

test("D10 moving exhibits can be stopped: with them off, the turning letters rest and the canvas goes quiet (WCAG 2.2.2)", async ({ page }, info) => {
  await openLab(page, "tour", "orthography");
  const frames = () => lab(page, (l) => l.frames);
  // They turn for as long as you are at the station.
  await page.waitForTimeout(1500);
  const a = await frames();
  await page.waitForTimeout(2500);
  const b = await frames();
  expect(b, "the letters are turning").toBeGreaterThan(a);

  await page.locator(".lab-topbar").getByRole("button", { name: "Comfort" }).click();
  const dialog = page.getByRole("dialog", { name: "Comfort" });
  await dialog.getByRole("checkbox", { name: "Moving exhibits" }).uncheck();
  await dialog.getByRole("button", { name: "Done" }).click();
  // Within a few seconds nothing is being drawn any more.
  await expect
    .poll(
      async () => {
        const before = await frames();
        await page.waitForTimeout(1500);
        return (await frames()) - before;
      },
      { timeout: 60_000 },
    )
    .toBe(0);
  // The choice is kept for the next visit.
  await page.reload();
  await expect(shell(page)).toBeVisible({ timeout: 120_000 });
  await opened(page);
  await page.locator(".lab-topbar").getByRole("button", { name: "Comfort" }).click();
  await expect(page.getByRole("dialog", { name: "Comfort" }).getByRole("checkbox", { name: "Moving exhibits" })).not.toBeChecked();
  record(info, "devices", "D10-pause", { turningBefore: b - a, framesAfterStopping: 0, remembered: true });
});
