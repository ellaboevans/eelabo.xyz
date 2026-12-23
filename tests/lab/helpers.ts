import { expect, test, type Page, type TestInfo } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

export const stations = ["foyer", "continuum", "token-tax", "orthography", "lexicon", "findings", "archive", "horizon"] as const;
export type StationId = (typeof stations)[number];
export const stationTitles: Record<StationId, string> = {
  foyer: "Foyer",
  continuum: "Continuum",
  "token-tax": "Token Tax",
  orthography: "Orthography",
  lexicon: "Lexicon",
  findings: "Findings",
  archive: "Archive",
  horizon: "Horizon",
};

/** The modes that have HTML to test. Look needs a motion sensor and VR a headset: neither exists here. */
export type View = "classic" | "tour" | "walk" | "preview";
export const views: View[] = ["classic", "tour", "walk", "preview"];
export const views3D: Exclude<View, "classic">[] = ["tour", "walk", "preview"];

export const isTouch = (info: TestInfo) => ["android", "iphone", "ipad"].includes(info.project.name);
/** Phones get the classic lab only: there is no way into 3D on them (capability.ts, HARD_REASONS). */
export const isPhone = (info: TestInfo) => ["android", "iphone"].includes(info.project.name);
export const PHONES_CLASSIC_ONLY = "Phones get the classic lab only; the 3D view isn't offered on them";
/** Skips a test that needs the 3D view, on the phone projects. */
export const skipOnPhones = (info: TestInfo = test.info()) => test.skip(isPhone(info), PHONES_CLASSIC_ONLY);

/**
 * Opens the lab in a view, at a station. The view is chosen the way a returning
 * visitor's is: from the remembered choice, set before the page's scripts run
 * (once, so a later reload keeps whatever the test changed).
 */
export async function openLab(page: Page, view: View, station: StationId = "foyer", query = "") {
  if (view !== "classic") skipOnPhones();
  await page.addInitScript((v) => {
    if (sessionStorage.getItem("e2e:init")) return;
    sessionStorage.setItem("e2e:init", "1");
    localStorage.setItem("lab:view", v);
    localStorage.removeItem("lab:view-live");
    // The ink line draws itself once per session; tests start with it drawn.
    sessionStorage.setItem("lab:line-drawn", "1");
  }, view);
  await page.goto(`/lab?at=${station}${query ? `&${query}` : ""}`);
  if (view === "classic") {
    await expect(page.locator("h1")).toBeVisible();
    // The shell decides the view after mount; classic is settled once the way into 3D is offered.
    await expect(
      page
        .getByRole("button", { name: "Explore the lab in 3D" })
        .or(page.getByText("needs WebGL2"))
        .or(page.getByText("made for bigger screens")),
    ).toBeVisible();
    return;
  }
  await expect(page.locator(`.lab-3d-shell[data-view="${view}"]`)).toBeVisible({ timeout: 120_000 });
  await opened(page);
  await settle(page);
}

/**
 * Waits until the 3D view is really open: its dialog is modal and its cross-fade
 * from the classic page has finished. (It is in the page, transparent and inert,
 * while it loads; a scan taken during the fade would see half-transparent text.)
 */
export async function opened(page: Page) {
  await page.waitForFunction(
    () => {
      const dialog = document.querySelector<HTMLDialogElement>("dialog.lab-3d");
      return !!dialog && dialog.open && getComputedStyle(dialog).opacity === "1";
    },
    null,
    { timeout: 120_000, polling: 100 },
  );
}

/** Waits for the 3D view to stop moving (camera glides, blinks, sheets). */
export async function settle(page: Page, ms = 700) {
  await page.waitForFunction(
    () => {
      const lab = (window as unknown as { _lab?: { transitioning: boolean } })._lab;
      return !lab || !lab.transitioning;
    },
    null,
    // Polled on a timer, not per frame: a software renderer on a busy machine can go seconds between frames.
    { timeout: 180_000, polling: 250 },
  );
  await page.waitForTimeout(ms);
}

export const shell = (page: Page) => page.locator(".lab-3d-shell");
export const currentView = (page: Page) => shell(page).getAttribute("data-view");
export const currentLayout = (page: Page) => shell(page).getAttribute("data-layout");
export const currentStation = (page: Page) => page.evaluate(() => new URLSearchParams(location.search).get("at"));

/** Chooses a view in the switcher: buttons on wide screens; on phones a select, with Classic as a button beside it. */
export async function chooseView(page: Page, label: "Tour" | "Walk" | "VR Preview" | "Classic") {
  const select = page.locator(".lab-3d select.lab-select");
  if (!(await select.count())) await page.locator(".lab-3d .lab-segmented").getByRole("button", { name: label, exact: true }).click();
  else if (label === "Classic") await page.locator(".lab-topbar").getByRole("button", { name: "Classic", exact: true }).click();
  else await select.selectOption({ label });
}

/** The top bar's button for the shortcuts: "Shortcuts", or "Keys" where the bar is narrow. */
export const shortcutsButton = (page: Page) => page.locator(".lab-topbar").getByRole("button", { name: /^(Shortcuts|Keys)$/ });
/** The views the switcher offers, in order, Classic included. */
export async function offeredViews(page: Page): Promise<string[]> {
  const select = page.locator(".lab-3d select.lab-select");
  if (await select.count()) return [...(await select.locator("option").allTextContents()), "Classic"];
  return page.locator(".lab-3d .lab-segmented button").allTextContents();
}

const EVIDENCE = path.join("test-results", "lab-evidence");

/** Records a finding for docs/lab: one JSON file per topic, project and key. */
export function record(info: TestInfo, topic: string, key: string, data: unknown) {
  const dir = path.join(EVIDENCE, topic);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${info.project.name}--${key}.json`), JSON.stringify(data, null, 1));
}

/** Where a screenshot kept as evidence goes (the test's own output folder is cleared by the next run). */
export function screenshotPath(info: TestInfo, name: string) {
  const dir = path.join(EVIDENCE, "screens");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${info.project.name}--${name}.png`);
}
