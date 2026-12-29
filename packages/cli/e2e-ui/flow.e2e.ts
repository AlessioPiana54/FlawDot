import type { Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { expectNoSeriousViolations } from "./axe.js";
import { startHarness, type Harness } from "./harness.js";

// The flow of section 3, in a real browser against the real server: the key (skipped, then given), the address, the
// estimate, the run, the report, the files, and a second run that is compared with the first. Axe looks at every state.

let harness: Harness;
let page: Page;
beforeAll(async () => {
  harness = await startHarness();
  const context = await harness.browser.newContext({
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  });
  page = await context.newPage();
});
afterAll(async () => {
  await harness?.close();
});

async function analyze(address: string): Promise<void> {
  await page.getByRole("link", { name: "New analysis" }).click();
  await page.getByLabel("Address").fill(address);
  await page.getByRole("radio", { name: "This page only" }).check();
  await page.getByRole("button", { name: "Find pages" }).click();
  await page.getByRole("heading", { name: "What FlawDot found" }).waitFor();
}

describe("the flow of FlawDot in the browser", () => {
  it("opens on the first screen, with the key that can be skipped", async () => {
    await page.goto(harness.url);
    await page.getByRole("heading", { name: "New analysis" }).waitFor();
    await page.getByRole("heading", { name: "Connect Claude" }).waitFor();
    await expectNoSeriousViolations(page, "New analysis with the key panel");
    await page.getByRole("button", { name: /Continue without AI/ }).click();
    expect(await page.getByRole("heading", { name: "Connect Claude" }).count()).toBe(0);
    await expectNoSeriousViolations(page, "New analysis without the key panel");
  });

  it("shows the estimate before anything is spent, and runs the analysis with the rules only", async () => {
    await analyze(`${harness.site.origin}/`);
    await expect(
      page
        .getByText(/Free · rules only|Free/)
        .first()
        .isVisible(),
    ).resolves.toBe(true);
    await expectNoSeriousViolations(page, "the estimate");
    await page.getByRole("button", { name: "Start analysis" }).click();
    await page.getByRole("heading", { name: "The analysis is running" }).waitFor();
    await expectNoSeriousViolations(page, "Running");
    await page.getByRole("heading", { name: "Analysis ended" }).waitFor({ timeout: 90_000 });
    await expectNoSeriousViolations(page, "Running, ended");
    await page.getByRole("link", { name: "Open the report" }).click();
    await page.getByRole("heading", { name: /^Report for/ }).waitFor();
    expect(harness.aiCalls).toHaveLength(0);
    expect(await page.getByText(/Verified/).count()).toBeGreaterThan(0);
    await expectNoSeriousViolations(page, "the report");
  });

  it("saves the report as a file", async () => {
    await page.getByRole("button", { name: "Markdown with prompts" }).click();
    const link = page.locator("a[download]").first();
    await link.waitFor();
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toMatch(/\.md$/);
    await expectNoSeriousViolations(page, "the report with a file");
  });

  it("takes a key, tests it, and asks the AI in the next analysis", async () => {
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("heading", { name: "Settings" }).waitFor();
    await expectNoSeriousViolations(page, "Settings without a key");
    await page.getByLabel("API key").fill("a-key-that-is-refused");
    await page.getByRole("button", { name: /Save/ }).first().click();
    await page.getByRole("alert").first().waitFor();
    await expectNoSeriousViolations(page, "Settings with a refused key");
    await page.getByLabel("API key").fill("a-key-that-is-fine");
    await page.getByRole("button", { name: /Save/ }).first().click();
    await page.getByText("A key is saved.").waitFor();
    await expectNoSeriousViolations(page, "Settings with a key");

    harness.site.repair();
    await analyze(`${harness.site.origin}/`);
    await page.getByRole("button", { name: "Start analysis" }).click();
    await page.getByRole("heading", { name: "Analysis ended" }).waitFor({ timeout: 120_000 });
    await page.getByRole("link", { name: "Open the report" }).click();
    await page.getByRole("heading", { name: /^Report for/ }).waitFor();
    expect(harness.aiCalls.length).toBeGreaterThan(0);
    await expectNoSeriousViolations(page, "the second report");
  });

  it("compares the second analysis with the first", async () => {
    await expect(
      page
        .getByText(/fixed|resolved/i)
        .first()
        .isVisible(),
    ).resolves.toBe(true);
  });

  it("lists both analyses in the history", async () => {
    await page.getByRole("link", { name: "History" }).click();
    await page.getByRole("heading", { name: "History" }).waitFor();
    expect(
      await page.locator("table a, ul a").filter({ hasText: /\d/ }).count(),
    ).toBeGreaterThanOrEqual(2);
    await expectNoSeriousViolations(page, "History");
  });
});
