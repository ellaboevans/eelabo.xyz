import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { checkFocus, resetWalk, type FocusCheck } from "./audit";
import { skipOnPhones, currentLayout, currentStation, currentView, opened, openLab, record, settle, shell, stations, stationTitles, views3D, type StationId } from "./helpers";

/**
 * The keyboard script in docs/lab/a11y.md, run for real. Every tab stop must
 * show a focus indicator and must not be hidden behind a sheet, a panel or a
 * bar (WCAG 2.4.7 Focus Visible, 2.4.11 Focus Not Obscured). Every control,
 * station and mode switch must work from the keyboard (2.1.1), with no trap (2.1.2).
 */

/** Safari moves focus to links and buttons with Option+Tab unless the visitor has turned full keyboard access on. */
const tabKey = (info: TestInfo) => (["webkit", "iphone", "ipad"].includes(info.project.name) ? "Alt+Tab" : "Tab");

interface Problem {
  where: string;
  stop: string;
  problem: string;
}

const stopName = (f: FocusCheck) => `${f.where} ${f.tag} "${f.name}"`;

function judge(where: string, f: FocusCheck | null, problems: Problem[]) {
  if (!f) {
    problems.push({ where, stop: "(nothing)", problem: "focus was lost to the page body" });
    return;
  }
  const stop = stopName(f);
  if (!f.indicator) problems.push({ where, stop, problem: "no focus indicator" });
  if (!f.inViewport) problems.push({ where, stop, problem: "focused off screen" });
  // All of it must show. Something bigger than the area it scrolls in can't be all on screen: most of it must show, and nothing may lie over it.
  else if (f.uncovered < (f.oversize && !f.coveredBy ? 0.6 : 0.99))
    problems.push({ where, stop, problem: `${Math.round((1 - f.uncovered) * 100)}% hidden behind ${f.coveredBy ?? "the edge of the screen"}` });
}

/** Tabs through every stop until the order comes round, judging each. Returns the stops in order. */
async function tabWalk(page: Page, info: TestInfo, where: string, problems: Problem[], max = 260): Promise<string[]> {
  await resetWalk(page);
  const order: string[] = [];
  let lost = 0;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(tabKey(info));
    const f = await checkFocus(page);
    if (!f) {
      // Past the last stop, focus leaves the page for the browser's own controls before coming back
      // to the first: one press in Chromium, two in WebKit from a dialog inside a dialog. More is a loss.
      if (++lost > 2) problems.push({ where, stop: `after "${order[order.length - 1]}"`, problem: "focus was lost to the page body" });
      continue;
    }
    if (f.revisit) break;
    judge(where, f, problems);
    order.push(stopName(f));
  }
  return order;
}

const finish = (info: TestInfo, key: string, data: Record<string, unknown>, problems: Problem[]) => {
  record(info, "keyboard", key, { ...data, problems });
  expect(problems, problems.map((p) => `${p.where}: ${p.stop}: ${p.problem}`).join("\n")).toEqual([]);
};

/** Goes to a station from the keyboard: Enter on its link in the station bar. No mouse anywhere in this file. */
async function goTo(page: Page, id: StationId) {
  await page.locator(`.lab-3d nav[aria-label="Lab stations"] a[href="?at=${id}"]`).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[id]);
  await settle(page, 300);
}

/**
 * Opens the lab and puts the browser in "keyboard" mode. Browsers draw the focus
 * ring (:focus-visible) for focus that follows a key press, and not for focus
 * that follows a click; a real keyboard user has always just pressed a key.
 */
async function open(page: Page, ...args: Parameters<typeof openLab> extends [Page, ...infer R] ? R : never) {
  await openLab(page, ...args);
  await page.keyboard.press("Shift");
}

/* ------------------------------------------------------------------------ */
/* 1. Every tab stop: visible, and not hidden                                */
/* ------------------------------------------------------------------------ */

test("K1 Classic: every tab stop shows focus and is not hidden", async ({ page }, info) => {
  const problems: Problem[] = [];
  await open(page, "classic");
  const order = await tabWalk(page, info, "classic", problems);
  expect(order.length).toBeGreaterThan(60);
  finish(info, "K1-classic", { stops: order.length, order }, problems);
});

for (const view of views3D) {
  test(`K2 ${view}: every tab stop at every station shows focus and is not hidden`, async ({ page }, info) => {
    test.setTimeout(900_000);
    const problems: Problem[] = [];
    await open(page, view, "foyer");
    const layout = await currentLayout(page);
    const counts: Record<string, number> = {};
    let first: string[] = [];
    for (const id of stations) {
      if (id !== "foyer") await goTo(page, id);
      if (layout === "sheet") {
        // At peek the panel's tools are out of reach on purpose (inert); with the sheet up they are tab stops.
        const peek = await tabWalk(page, info, `${view} · ${id} · sheet at peek`, problems);
        counts[`${id} (peek)`] = peek.length;
        if (id === "foyer") first = peek;
        const more = page.getByRole("button", { name: "Show more of the panel" });
        await more.focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(450);
      }
      const order = await tabWalk(page, info, `${view} · ${id}`, problems);
      counts[id] = order.length;
      if (id === "foyer" && layout !== "sheet") first = order;
      if (layout === "sheet") {
        const less = page.getByRole("button", { name: "Show less of the panel" });
        await less.focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(450);
      }
    }
    finish(info, `K2-${view}`, { layout, stops: counts, orderAtFoyer: first }, problems);
  });
}

/* ------------------------------------------------------------------------ */
/* 2. Stations from the keyboard                                             */
/* ------------------------------------------------------------------------ */

test("K3 Tour: every station from the station bar and from the 3D view's keys", async ({ page }, info) => {
  test.setTimeout(600_000);
  const problems: Problem[] = [];
  await open(page, "tour", "foyer");
  const log: string[] = [];

  // The station bar: Enter on each link. Focus moves to the panel heading, which shows it.
  for (const id of [...stations].reverse()) {
    const link = page.locator(`.lab-3d nav[aria-label="Lab stations"] a[href="?at=${id}"]`);
    await link.focus();
    judge(`bar link ${id}`, await checkFocus(page), problems);
    await page.keyboard.press("Enter");
    await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[id]);
    await expect(page).toHaveURL(new RegExp(`at=${id}`));
    await settle(page, 200);
    await expect(page.locator("#lab-panel-title")).toBeFocused();
    judge(`heading after choosing ${id}`, await checkFocus(page), problems);
    await expect(link).toHaveAttribute("aria-current", "step");
    log.push(`bar → ${id}`);
  }

  // The 3D view's own keys. Focus stays in the view, so the next key works.
  const view = page.locator(".lab-3d .lab-canvas");
  await view.focus();
  judge("3D view", await checkFocus(page), problems);
  // Its instructions show when it takes focus, and the first key puts them away (WCAG 1.4.13).
  const help = page.locator("#lab-canvas-help");
  await expect(help).toBeInViewport();
  expect((await help.boundingBox())!.width, "the instructions are showing").toBeGreaterThan(100);
  const press = async (key: string, want: StationId) => {
    await page.keyboard.press(key);
    await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[want]);
    await expect(page).toHaveURL(new RegExp(`at=${want}`));
    await settle(page, 150);
    await expect(view).toBeFocused();
    log.push(`${key} → ${want}`);
  };
  await press("ArrowRight", "continuum");
  expect((await help.boundingBox())!.width, "the instructions are hidden after a key").toBeLessThanOrEqual(1);
  await press("]", "token-tax");
  await press("ArrowLeft", "continuum");
  await press("[", "foyer");
  await press("End", "horizon");
  await press("Home", "foyer");
  for (let i = 0; i < stations.length; i++) await press(String(i + 1), stations[i]);
  // At the last station, "next" does nothing rather than wrapping or erroring.
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  expect(await currentStation(page)).toBe("horizon");

  // ? opens the shortcuts; Esc closes them and focus comes back to the view.
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(view).toBeFocused();
  expect(await currentView(page)).toBe("tour");

  // Back and Forward step through the stations visited.
  await page.goBack();
  await expect(page.locator("#lab-panel-title")).toContainText(stationTitles["archive"]);
  await page.goForward();
  await expect(page.locator("#lab-panel-title")).toContainText(stationTitles["horizon"]);
  finish(info, "K3-stations", { log }, problems);
});

/* ------------------------------------------------------------------------ */
/* 3. Every control, from the keyboard                                       */
/* ------------------------------------------------------------------------ */

for (const view of ["classic", "tour"] as const) {
  test(`K4 ${view}: every kind of control at every station works from the keyboard`, async ({ page }, info) => {
    test.setTimeout(600_000);
    const problems: Problem[] = [];
    const done: string[] = [];
    await open(page, view, "foyer");
    const sheet = view !== "classic" && (await currentLayout(page)) === "sheet";
    /** The station's panel: its section in Classic, the side panel or sheet in 3D. */
    const panelOf = (id: StationId) => (view === "classic" ? page.locator(`section#${id}`) : page.locator(".lab-3d").locator(sheet ? ".lab-sheet-body" : ".lab-side-panel"));
    const at = async (id: StationId) => {
      if (view === "classic") return panelOf(id);
      if (sheet && id !== "foyer") {
        await page.getByRole("button", { name: "Show less of the panel" }).focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
      }
      if (id !== "foyer") await goTo(page, id);
      if (sheet) {
        await page.getByRole("button", { name: "Show more of the panel" }).focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(450);
      }
      return panelOf(id);
    };
    /** Focuses a control, checks its focus is shown and not hidden, and presses a key on it. */
    const key = async (target: ReturnType<Page["locator"]>, k: string, what: string) => {
      await target.focus();
      await page.waitForTimeout(60);
      judge(what, await checkFocus(page), problems);
      await page.keyboard.press(k);
      done.push(`${what}: ${k}`);
    };

    // Foyer: Start the tour.
    let panel = await at("foyer");
    await key(panel.getByRole("button", { name: /Start the tour/ }), "Enter", "foyer · Start the tour");
    if (view === "classic") await expect(page.locator("section#continuum h2")).toBeFocused();
    else {
      await expect(page.locator("#lab-panel-title")).toContainText("Continuum");
      await settle(page, 300);
    }

    // Continuum: word choice, the slider, the checkbox, a tone button.
    panel = await at("continuum");
    await key(panel.getByRole("button", { name: "Go / Went" }), "Enter", "continuum · word");
    await expect(panel.getByRole("button", { name: "Go / Went" })).toHaveAttribute("aria-pressed", "true");
    const slider = panel.getByRole("slider");
    await key(slider, "End", "continuum · slider End");
    await expect(slider).toHaveAttribute("aria-valuetext", /Pidgin/);
    await key(slider, "ArrowLeft", "continuum · slider ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuetext", /Nzema/);
    const ipa = panel.getByRole("checkbox", { name: "Show IPA" });
    const was = await ipa.isChecked();
    await key(ipa, "Space", "continuum · Show IPA");
    expect(await ipa.isChecked()).toBe(!was);
    const tone = panel.locator("button[aria-pressed]").filter({ hasText: "Play" }).nth(1);
    await key(tone, "Enter", "continuum · tone pair");
    await expect(tone).toHaveAttribute("aria-pressed", "true");

    // Token Tax: sentence and tokenizer choices, and the arrow keys through a row of tokens.
    panel = await at("token-tax");
    await key(panel.getByRole("button", { name: /Nzema/ }), "Space", "token tax · sentence");
    await expect(panel.getByRole("button", { name: /Nzema/ })).toHaveAttribute("aria-pressed", "true");
    await key(panel.getByRole("button", { name: "ByT5 bytes" }), "Enter", "token tax · tokenizer");
    await expect(panel.getByRole("button", { name: "ByT5 bytes" })).toHaveAttribute("aria-pressed", "true");
    const row = panel.getByRole("listbox").last();
    const firstToken = row.getByRole("option").first();
    await key(firstToken, "ArrowRight", "token tax · token row ArrowRight");
    await expect(row.getByRole("option").nth(1)).toBeFocused();
    judge("token tax · second token", await checkFocus(page), problems);
    await page.keyboard.press("End");
    await expect(row.getByRole("option").last()).toBeFocused();
    judge("token tax · last token", await checkFocus(page), problems);
    await page.keyboard.press("Home");
    await expect(firstToken).toBeFocused();

    // Orthography: a preset, typing, and Normalise.
    panel = await at("orthography");
    await key(panel.getByRole("button", { name: /Informal Social Media Twi/ }), "Enter", "orthography · preset");
    const text = panel.getByRole("textbox");
    await text.focus();
    judge("orthography · text box", await checkFocus(page), problems);
    await text.fill("Enkye koraa");
    await expect(text).toHaveValue("Enkye koraa");
    await key(panel.getByRole("button", { name: "Normalise this text" }), "Enter", "orthography · Normalise");

    // Lexicon: a category, a concept, and the scrolling table itself.
    panel = await at("lexicon");
    await key(panel.getByRole("button", { name: "Nouns" }), "Enter", "lexicon · category");
    await expect(panel.getByRole("button", { name: "Go / Went" })).toHaveCount(0);
    await key(panel.getByRole("button", { name: "Water" }), "Enter", "lexicon · concept");
    await expect(panel.getByRole("button", { name: "Water" })).toHaveAttribute("aria-pressed", "true");
    await expect(panel.getByText(/Asante retains closing diphthong/)).toBeVisible();
    await panel.getByRole("region", { name: /Concepts by variety/ }).focus();
    judge("lexicon · table region", await checkFocus(page), problems);

    // Findings: the links, Copy BibTeX, and the citation block.
    panel = await at("findings");
    await panel.getByRole("link", { name: "Full report" }).focus();
    judge("findings · Full report link", await checkFocus(page), problems);
    await panel.getByRole("button", { name: /Copy BibTeX|Copied/ }).focus();
    judge("findings · Copy BibTeX", await checkFocus(page), problems);
    await panel.getByLabel("BibTeX citation").focus();
    judge("findings · citation block", await checkFocus(page), problems);
    if (view === "tour") {
      const show = panel.getByRole("button", { name: /on the model/ }).first();
      await key(show, "Enter", "findings · Show on the model");
      await expect(show).toHaveAttribute("aria-pressed", "true");
    }

    // Archive: search, a variety, Read (focus goes to the reader), Close.
    panel = await at("archive");
    const search = panel.getByRole("searchbox");
    await search.focus();
    judge("archive · search", await checkFocus(page), problems);
    await page.keyboard.type("gyima");
    await expect(panel.getByText(/2 of 7 sentences/)).toBeVisible();
    await search.fill("");
    await key(panel.getByRole("button", { name: "Pidgin", exact: true }), "Enter", "archive · variety");
    await expect(panel.getByText(/2 of 7 sentences/)).toBeVisible();
    await key(panel.getByRole("button", { name: /^Read PID-22/ }), "Enter", "archive · Read");
    const reader = panel.getByRole("article");
    await expect(reader).toBeFocused();
    judge("archive · the open sentence", await checkFocus(page), problems);
    await key(reader.getByRole("button", { name: "Close" }), "Enter", "archive · Close");
    await expect(reader).toHaveCount(0);
    judge("archive · after closing the sentence", await checkFocus(page), problems);

    // Horizon: a question (a disclosure in 3D), and the contact link.
    panel = await at("horizon");
    if (view === "tour") {
      const question = panel.getByRole("button", { name: /^Dialect Continua/ });
      await key(question, "Enter", "horizon · question");
      await expect(question).toHaveAttribute("aria-expanded", "true");
      await settle(page, 1300);
      await key(panel.getByRole("button", { name: "Step back" }), "Enter", "horizon · Step back");
      await expect(question).toHaveAttribute("aria-expanded", "false");
      judge("horizon · after stepping back", await checkFocus(page), problems);
    }
    await panel.getByRole("link", { name: "Get in touch" }).focus();
    judge("horizon · Get in touch", await checkFocus(page), problems);

    finish(info, `K4-controls-${view}`, { controls: done.length, done }, problems);
  });
}

/* ------------------------------------------------------------------------ */
/* 4. Mode switches, dialogs and Esc                                         */
/* ------------------------------------------------------------------------ */

test("K5 Mode switches from the keyboard keep focus, and Esc steps back one level at a time", async ({ page }, info) => {
  skipOnPhones(info);
  test.setTimeout(600_000);
  const problems: Problem[] = [];
  const log: string[] = [];
  await open(page, "classic", "lexicon");

  // Classic → Tour: Enter on the way in. Focus lands on the station's heading inside the 3D view.
  const enter = page.getByRole("button", { name: "Explore the lab in 3D" });
  await enter.focus();
  judge("classic · Explore the lab in 3D", await checkFocus(page), problems);
  await page.keyboard.press("Enter");
  await expect(shell(page)).toBeVisible({ timeout: 120_000 });
  await opened(page);
  await settle(page);
  await expect(page.locator("#lab-panel-title")).toContainText("Lexicon");
  await expect(page.locator("#lab-panel-title")).toBeFocused();
  judge("tour · heading on entering", await checkFocus(page), problems);
  log.push("Enter on Explore → Tour at Lexicon, focus on the panel heading");

  // The skip link is the first stop and goes to the panel heading.
  await page.locator(".lab-skip").focus();
  judge("skip link", await checkFocus(page), problems);
  await page.keyboard.press("Enter");
  await expect(page.locator("#lab-panel-title")).toBeFocused();

  // Each mode, from the switcher. Focus stays on the switcher: it is never dropped to the page.
  const select = page.locator(".lab-3d select.lab-select");
  const usesSelect = (await select.count()) > 0;
  for (const [label, view] of [["Walk", "walk"], ["VR Preview", "preview"], ["Tour", "tour"], ["Walk", "walk"]] as const) {
    if (usesSelect) {
      await select.focus();
      await select.selectOption({ label });
    } else {
      const button = page.locator(".lab-3d .lab-segmented").getByRole("button", { name: label, exact: true });
      await button.focus();
      await page.keyboard.press("Enter");
    }
    await expect(shell(page)).toHaveAttribute("data-view", view);
    await settle(page, 500);
    const f = await checkFocus(page);
    judge(`switcher after choosing ${label}`, f, problems);
    expect(f?.where, `focus after choosing ${label}`).toBe(".lab-topbar");
    expect(await currentStation(page)).toBe("lexicon");
    log.push(`${label}: view is ${view}, focus still on the switcher, station unchanged`);
  }

  // Comfort: opens with focus inside, Tab stays inside, Space toggles, Esc closes and returns focus.
  const comfort = page.locator(".lab-topbar").getByRole("button", { name: "Comfort" });
  await comfort.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Comfort" });
  await expect(dialog).toBeVisible();
  const inside = await tabWalk(page, info, "comfort dialog", problems, 40);
  expect(inside.every((s) => s.startsWith(".lab-shortcuts")), `tab stops in the comfort dialog: ${inside.join(" | ")}`).toBe(true);
  const smooth = dialog.getByRole("checkbox", { name: /Smooth movement/ });
  await smooth.focus();
  await page.keyboard.press("Space");
  await expect(smooth).toBeChecked();
  await page.keyboard.press("Space");
  await expect(smooth).not.toBeChecked();
  const two = dialog.getByRole("radio", { name: "2.0 s" });
  await dialog.getByRole("radio", { name: "1.2 s" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(two).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(comfort).toBeFocused();
  expect(await currentView(page)).toBe("walk");
  log.push("Comfort dialog: focus stays inside, Space and arrows work, Esc returns focus to its button");

  // Esc, one level at a time: Walk → Tour → Classic, where focus is on the station's heading.
  await page.locator(".lab-3d .lab-canvas").focus();
  await page.keyboard.press("Escape");
  await expect(shell(page)).toHaveAttribute("data-view", "tour");
  judge("after Esc from Walk", await checkFocus(page), problems);
  // A change of view that didn't come from the switcher is announced.
  await expect(page.locator(".lab-3d [role=status].sr-only")).toHaveText("View: Tour");
  await page.locator(".lab-3d .lab-canvas").focus();
  await page.keyboard.press("Escape");
  await expect(shell(page)).toBeHidden();
  await expect(page.locator("section#lexicon h2")).toBeFocused();
  judge("classic · heading after leaving 3D", await checkFocus(page), problems);
  log.push("Esc: Walk → Tour → Classic, focus on the Lexicon heading");
  finish(info, "K5-modes", { log, comfortStops: inside.length }, problems);
});

/* ------------------------------------------------------------------------ */
/* 5. Walk and VR Preview from the keyboard                                  */
/* ------------------------------------------------------------------------ */

type Walker = { x: number; z: number; yaw: number; pitch: number };
const walker = (page: Page) => page.evaluate(() => {
  const w = (window as unknown as { _labWalker: Walker })._labWalker;
  return { x: w.x, z: w.z, yaw: w.yaw, pitch: w.pitch };
});

test("K6 Walk: the keys walk, turn and look; walking into a bay changes the station", async ({ page }, info) => {
  test.setTimeout(420_000);
  const problems: Problem[] = [];
  await open(page, "walk", "token-tax");
  const view = page.locator(".lab-3d .lab-canvas");
  await view.focus();
  judge("walk · 3D view", await checkFocus(page), problems);
  const dist = (a: Walker, b: Walker) => Math.hypot(a.x - b.x, a.z - b.z);
  const moved: Record<string, string> = {};
  /** Holds a key until `enough` says the walker has answered it (a busy machine draws fewer frames, so not for a fixed time). */
  const hold = async (key: string, what: string, enough: (now: Walker, before: Walker) => boolean, show: (now: Walker, before: Walker) => string) => {
    const before = await walker(page);
    await page.keyboard.down(key);
    await expect.poll(async () => enough(await walker(page), before), { message: what, timeout: 60_000 }).toBe(true);
    await page.keyboard.up(key);
    await page.waitForTimeout(400);
    moved[key] = show(await walker(page), before);
  };
  const metres = (now: Walker, before: Walker) => `${dist(now, before).toFixed(2)} m`;
  const degrees = (r: number) => `${((r * 180) / Math.PI).toFixed(0)}°`;
  await hold("s", "S walks backwards", (n, b) => dist(n, b) > 0.3, metres);
  await hold("w", "W walks forwards", (n, b) => dist(n, b) > 0.3, metres);
  await hold("a", "A steps sideways", (n, b) => dist(n, b) > 0.2, metres);
  await hold("ArrowLeft", "← turns", (n, b) => Math.abs(n.yaw - b.yaw) > 0.2, (n, b) => degrees(n.yaw - b.yaw));
  await hold("PageUp", "Page Up looks up", (n, b) => n.pitch > b.pitch + 0.05, (n, b) => degrees(n.pitch - b.pitch));
  await expect(view).toBeFocused();

  // Station keys still work, and teleport to that station's spot.
  await page.keyboard.press("6");
  await expect(page.locator("#lab-panel-title")).toContainText("Findings");
  await settle(page, 500);
  await expect(view).toBeFocused();

  // Walking into a bay: from the corridor outside the Archive, W walks in. The station, the URL,
  // the bar and the panel follow, and focus stays in the view.
  await page.evaluate(() => Object.assign((window as unknown as { _labWalker: Walker })._labWalker, { x: 1.2, z: -48, yaw: -Math.PI / 2, pitch: 0 }));
  await page.keyboard.down("w");
  await expect(page).toHaveURL(/at=archive/, { timeout: 120_000 });
  await page.keyboard.up("w");
  await expect(page.locator("#lab-panel-title")).toContainText("Archive");
  await expect(page.locator('.lab-3d nav[aria-label="Lab stations"] a[href="?at=archive"]')).toHaveAttribute("aria-current", "step");
  await expect(view).toBeFocused();
  await expect(page.locator(".lab-3d [role=status].sr-only")).toContainText("Station 7 of 8: Archive");
  finish(info, "K6-walk", { moved }, problems);
});

test("K7 VR Preview: the arrow keys look around; Enter selects what the reticle is on; so does looking at it", async ({ page }, info) => {
  test.setTimeout(420_000);
  const problems: Problem[] = [];
  // Dwell off to start with, so the Enter key is what selects.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e:comfort")) {
      sessionStorage.setItem("e2e:comfort", "1");
      localStorage.setItem("lab:comfort", JSON.stringify({ dwell: false }));
    }
  });
  await open(page, "preview", "lexicon");
  const view = page.locator(".lab-3d .lab-canvas");
  await view.focus();
  judge("preview · 3D view", await checkFocus(page), problems);
  const before = await walker(page);
  await page.keyboard.down("ArrowLeft");
  await expect.poll(async () => (await walker(page)).yaw, { message: "← looks left", timeout: 60_000 }).toBeGreaterThan(before.yaw + 0.1);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("ArrowUp");
  await expect.poll(async () => (await walker(page)).pitch, { message: "↑ looks up", timeout: 60_000 }).toBeGreaterThan(before.pitch + 0.05);
  await page.keyboard.up("ArrowUp");
  await page.waitForTimeout(500);
  const after = await walker(page);
  expect(Math.hypot(after.x - before.x, after.z - before.z), "the arrow keys don't walk in VR Preview").toBeLessThan(0.01);

  // Aim at the Findings ring across the corridor. The reticle darkens; Enter selects.
  const aim = async () => {
    await page.evaluate(() => Object.assign((window as unknown as { _labWalker: Walker })._labWalker, { yaw: 0.619, pitch: -0.096 }));
    await page.keyboard.press("PageUp");
  };
  await aim();
  await expect(page.locator(".lab-3d .lab-reticle")).toHaveAttribute("data-on", "true", { timeout: 60_000 });
  // With dwell off, looking alone does nothing.
  await page.waitForTimeout(2500);
  expect(await currentStation(page)).toBe("lexicon");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/at=findings/);
  await expect(page.locator("#lab-panel-title")).toContainText("Findings");
  await expect(view).toBeFocused();

  // Dwell on (from the keyboard, in Comfort): now looking at the ring for 1.2 s selects it.
  await page.keyboard.press("5");
  await expect(page.locator("#lab-panel-title")).toContainText("Lexicon");
  await settle(page, 600);
  await page.locator(".lab-topbar").getByRole("button", { name: "Comfort" }).focus();
  await page.keyboard.press("Enter");
  const dwell = page.getByRole("dialog", { name: "Comfort" }).getByRole("checkbox", { name: /Select by looking/ });
  await dwell.focus();
  await page.keyboard.press("Space");
  await expect(dwell).toBeChecked();
  await page.keyboard.press("Escape");
  // The dialog fades out before it closes, and hands focus back to Comfort; then on to the view.
  await expect(page.getByRole("dialog", { name: "Comfort" })).toBeHidden();
  await view.focus();
  await aim();
  await expect(page).toHaveURL(/at=findings/, { timeout: 60_000 });
  await expect(view).toBeFocused();
  finish(info, "K7-preview", { yawTurned: after.yaw - before.yaw, pitchTurned: after.pitch - before.pitch, enterSelects: true, dwellSelects: true }, problems);
});
