import type { Page } from "playwright-core";
import { afterAll, beforeAll, describe, it } from "vitest";
import { expectNoSeriousViolations } from "./axe.js";
import { startHarness, type Harness } from "./harness.js";

// U1 on the states that the flow does not pass through: a narrow screen, a page that does not exist, a refused address.
let harness: Harness;
let page: Page;
beforeAll(async () => {
  harness = await startHarness();
  const context = await harness.browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await context.newPage();
});
afterAll(async () => {
  await harness?.close();
});

describe("accessibility of the other states", () => {
  it("New analysis on a narrow screen", async () => {
    await page.goto(harness.url);
    await page.getByRole("heading", { name: "New analysis" }).waitFor();
    await expectNoSeriousViolations(page, "New analysis, 390 px");
  });

  it("an address that cannot be looked at shows its message", async () => {
    await page.getByRole("button", { name: /Skip, use rules only/ }).click();
    await page.getByLabel("Page URL").fill("http://127.0.0.1:1/");
    await page.getByRole("button", { name: "Find pages" }).click();
    await page.getByRole("alert").first().waitFor({ timeout: 60_000 });
    await expectNoSeriousViolations(page, "New analysis with a message");
  });

  it("History, Settings and the estimate on a narrow screen", async () => {
    await page.getByRole("link", { name: "History" }).click();
    await page.getByRole("heading", { name: "History" }).waitFor();
    await expectNoSeriousViolations(page, "History empty, 390 px");
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("heading", { name: "Settings" }).waitFor();
    await expectNoSeriousViolations(page, "Settings, 390 px");
  });

  it("a screen that does not exist", async () => {
    await page.goto(new URL("/nowhere", harness.url).href + "#p=" + harness.url.split("#p=")[1]);
    await page.getByRole("heading", { name: "This page does not exist" }).waitFor();
    await expectNoSeriousViolations(page, "not found");
  });
});
