import type { Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { expectNoSeriousViolations } from "./axe.js";
import { startHarness, type Harness } from "./harness.js";

// The screen of a run that is still going: a capture that is done has a link to its page in the report, and the screen is
// as accessible as the others while it changes.

let harness: Harness;
let page: Page;
beforeAll(async () => {
  harness = await startHarness();
  const context = await harness.browser.newContext({ viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
});
afterAll(async () => {
  await harness?.close();
});

describe("the screen of a run that goes on", () => {
  it("links a capture that is done to its page in the report, before the run is over", async () => {
    await page.goto(harness.url);
    await page.getByRole("button", { name: /Skip, use rules only/ }).click();
    await page.getByLabel("Page URL").fill(`${harness.site.origin}/`);
    await page.getByRole("button", { name: "Find pages" }).click();
    await page.getByRole("heading", { name: "Choose what to analyze" }).waitFor();
    // One page is read quickly, and the others slowly, so that the run is still going when the first one is done.
    harness.site.slow(3000);
    await page.getByRole("button", { name: "Start analysis" }).click();
    await page.getByRole("heading", { name: /^Analyzing/ }).waitFor();

    const view = page.getByRole("link", { name: /^View/ }).first();
    await view.waitFor({ timeout: 60_000 });
    await expectNoSeriousViolations(page, "Running with a capture done");
    const where = (await view.textContent()) ?? "";
    // The screen of the run is long when there are many captures: the report opens at its top all the same.
    await page.evaluate(() => {
      document.body.style.minHeight = "4000px";
      window.scrollTo(0, 800);
    });
    await view.click();

    await page.getByRole("heading", { name: /^Report for/ }).waitFor();
    expect(page.url()).toMatch(/\/runs\/[^/?]+\?page=\d+/);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // The page that is open is the one that the link named: its path and its viewport.
    const named = /(https?:\/\/[^\s,]+), (Desktop|Mobile)/.exec(where);
    expect(named).not.toBeNull();
    const path = new URL(named?.[1] ?? "").pathname;
    const picked = page
      .getByRole("navigation", { name: "Pages of the report" })
      .locator('[aria-current="true"]');
    // The button says the page and the viewport first, then how many problems there are.
    expect(((await picked.textContent()) ?? "").replace(/\s+/g, " ").trim()).toMatch(
      new RegExp(`^${path.replace(/[/.]/g, (one) => `\\${one}`)} · ${named?.[2] ?? ""}`),
    );
  });
});
