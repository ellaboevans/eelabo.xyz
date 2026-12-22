import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { chooseView, currentLayout, openLab, record, settle, shortcutsButton, stations, stationTitles, views3D, type StationId } from "./helpers";

/**
 * axe-core against WCAG 2.2 AA (and the A and AA rules of 2.0 and 2.1 it builds
 * on), in every mode that has HTML: Classic, Tour, Walk and VR Preview, at every
 * station, plus the dialogs and the states a visitor can put a panel in.
 * Zero violations is the bar.
 */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

interface Finding {
  where: string;
  id: string;
  impact: string | null | undefined;
  help: string;
  nodes: { target: string; summary: string }[];
}

async function scan(page: Page, where: string, findings: Finding[], counts: { scans: number; passes: number }) {
  // Buttons change colour over 150 ms when pressed: scan the settled page, not a transition half way through.
  await page.waitForTimeout(400);
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  counts.scans += 1;
  counts.passes += result.passes.length;
  for (const v of result.violations) {
    findings.push({
      where,
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 6).map((n) => ({ target: n.target.join(" "), summary: (n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 260) })),
    });
  }
}

function finish(info: TestInfo, key: string, findings: Finding[], counts: { scans: number; passes: number }) {
  record(info, "axe", key, { ...counts, violations: findings });
  expect(findings, findings.map((f) => `${f.where}: ${f.id} (${f.nodes.map((n) => n.target).join(" | ")})`).join("\n")).toEqual([]);
}

/** Goes to a station with the station bar, as a visitor would. */
async function goTo(page: Page, id: StationId) {
  await page.locator(`.lab-3d nav[aria-label="Lab stations"] a[href="?at=${id}"]`).click();
  await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[id]);
  await settle(page);
}

test("Classic: the whole page", async ({ page }, info) => {
  const findings: Finding[] = [];
  const counts = { scans: 0, passes: 0 };
  await openLab(page, "classic");
  await scan(page, "classic", findings, counts);

  // The states the panels can be put in.
  await page.locator("#lexicon").getByRole("button", { name: "Water" }).click();
  await page.locator("#archive").getByRole("button", { name: /^Read NZ-02/ }).click();
  await page.locator("#archive").getByRole("searchbox").fill("gyima");
  await page.locator("#token-tax").getByRole("button", { name: "ByT5 bytes" }).click();
  await page.locator("#orthography").getByRole("button", { name: /Homoglyph/ }).click();
  await scan(page, "classic, panels in use", findings, counts);

  await page.locator("#archive").getByRole("searchbox").fill("zzzz");
  await scan(page, "classic, empty search", findings, counts);
  finish(info, "classic", findings, counts);
});

for (const view of views3D) {
  test(`${view}: every station, the dialogs and the panel states`, async ({ page }, info) => {
    test.setTimeout(900_000);
    const findings: Finding[] = [];
    const counts = { scans: 0, passes: 0 };
    await openLab(page, view, "foyer");
    const layout = await currentLayout(page);

    for (const id of stations) {
      if (id !== "foyer") await goTo(page, id);
      if (layout === "sheet") {
        // At peek first, then with the panel up, where its tools are.
        await scan(page, `${view} · ${id} · sheet at peek`, findings, counts);
        await page.getByRole("button", { name: "Show more of the panel" }).click();
        await page.waitForTimeout(450);
      }
      await scan(page, `${view} · ${id}`, findings, counts);
      if (layout === "sheet") {
        await page.getByRole("button", { name: "Show less of the panel" }).click();
        await page.waitForTimeout(450);
      }
    }

    // Panel states, at the stations where choosing something adds content.
    const panel = page.locator(".lab-3d").locator(layout === "sheet" ? ".lab-sheet-body" : ".lab-side-panel");
    const up = async () => {
      if (layout !== "sheet") return;
      await page.getByRole("button", { name: "Show more of the panel" }).click();
      await page.getByRole("button", { name: "Show more of the panel" }).click();
      await page.waitForTimeout(450);
    };
    await goTo(page, "archive");
    await up();
    await panel.getByRole("button", { name: /^Read NZ-02/ }).click();
    await scan(page, `${view} · archive · a card open, sheet full`, findings, counts);
    await goTo(page, "horizon");
    await panel.getByRole("button", { name: /^Tone & Prosody/ }).click();
    await settle(page, 1400);
    await scan(page, `${view} · horizon · a doorway open`, findings, counts);
    await goTo(page, "lexicon");
    await panel.getByRole("button", { name: "Water" }).click();
    await scan(page, `${view} · lexicon · a concept chosen`, findings, counts);

    // The two dialogs.
    await shortcutsButton(page).click();
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
    await scan(page, `${view} · shortcuts dialog`, findings, counts);
    await page.getByRole("dialog", { name: "Keyboard shortcuts" }).getByRole("button", { name: "Close" }).click();
    await page.locator(".lab-topbar").getByRole("button", { name: "Comfort" }).click();
    await expect(page.getByRole("dialog", { name: "Comfort" })).toBeVisible();
    await scan(page, `${view} · comfort dialog`, findings, counts);
    await page.getByRole("dialog", { name: "Comfort" }).getByRole("button", { name: "Done" }).click();

    finish(info, view, findings, counts);
  });
}

test("the view switcher keeps the page clean while changing mode", async ({ page }, info) => {
  const findings: Finding[] = [];
  const counts = { scans: 0, passes: 0 };
  await openLab(page, "tour", "token-tax");
  for (const label of ["Walk", "VR Preview", "Tour"] as const) {
    await chooseView(page, label);
    await settle(page, 900);
    await scan(page, `after switching to ${label}`, findings, counts);
  }
  await chooseView(page, "Classic");
  await expect(page.getByRole("button", { name: "Explore the lab in 3D" })).toBeVisible();
  await scan(page, "after switching to Classic", findings, counts);
  finish(info, "switching", findings, counts);
});
