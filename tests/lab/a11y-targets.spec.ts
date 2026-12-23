import { expect, test } from "@playwright/test";
import { measureTargets, type Target } from "./audit";
import { currentLayout, isTouch, openLab, record, settle, shortcutsButton, stations, stationTitles, views3D } from "./helpers";

/**
 * Target size. WCAG 2.2's 2.5.8 asks for 24 by 24 CSS pixels; the lab holds
 * itself to that with a mouse and to 44 by 44 on touch screens. Links and
 * buttons in the middle of a sentence are the criterion's "inline" exception:
 * they are listed in the evidence, not failed.
 */
const check = (targets: Target[], min: number) => targets.filter((t) => !t.inline && (t.width < min || t.height < min));
const line = (t: Target) => `${t.where} ${t.tag} "${t.name}" ${t.width}×${t.height}`;

test("Classic: every target is big enough", async ({ page }, info) => {
  const min = isTouch(info) ? 44 : 24;
  await openLab(page, "classic");
  const targets = await measureTargets(page);
  const small = check(targets, min);
  record(info, "targets", "classic", { min, measured: targets.length, inline: targets.filter((t) => t.inline).map(line), small: small.map(line) });
  expect(small.map(line)).toEqual([]);
});

for (const view of views3D) {
  test(`${view}: every target is big enough, at every station`, async ({ page }, info) => {
    test.setTimeout(720_000);
    const min = isTouch(info) ? 44 : 24;
    await openLab(page, view, "foyer");
    const sheet = (await currentLayout(page)) === "sheet";
    const small = new Set<string>();
    const inline = new Set<string>();
    let measured = 0;
    const measure = async () => {
      const targets = await measureTargets(page, "dialog.lab-3d");
      measured += targets.length;
      check(targets, min).forEach((t) => small.add(line(t)));
      targets.filter((t) => t.inline).forEach((t) => inline.add(line(t)));
    };
    for (const id of stations) {
      if (id !== "foyer") {
        await page.locator(`.lab-3d nav[aria-label="Lab stations"] a[href="?at=${id}"]`).click();
        await expect(page.locator("#lab-panel-title")).toContainText(stationTitles[id]);
        await settle(page, 300);
      }
      if (sheet) {
        // With the sheet up, where the panel's controls are.
        await page.getByRole("button", { name: "Show more of the panel" }).click();
        await page.getByRole("button", { name: "Show more of the panel" }).click();
        await page.waitForTimeout(400);
      }
      await measure();
      if (sheet) {
        await page.getByRole("button", { name: "Show less of the panel" }).click();
        await page.getByRole("button", { name: "Show less of the panel" }).click();
        await page.waitForTimeout(400);
      }
    }
    for (const button of [shortcutsButton(page), page.locator(".lab-topbar").getByRole("button", { name: "Comfort" })]) {
      await button.click();
      await page.waitForTimeout(300);
      await measure();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
    record(info, "targets", view, { min, measured, inline: Array.from(inline), small: Array.from(small) });
    expect(Array.from(small)).toEqual([]);
  });
}
