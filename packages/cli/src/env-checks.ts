import { existsSync } from "node:fs";

/** What to say when Chromium is not on this computer: the command that puts it there. */
export const CHROMIUM_MISSING =
  "FlawDot needs Chromium to look at pages, and it is not installed. Run:\n  npx playwright-core install chromium\nthen start FlawDot again.";

/** Whether the Chromium of Playwright is on this computer. It is looked for in its place; nothing is started. */
export async function chromiumInstalled(): Promise<boolean> {
  try {
    const { chromium } = await import("playwright-core");
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}
