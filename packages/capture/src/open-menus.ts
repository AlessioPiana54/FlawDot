import { isFlawDotError, type AbortSignalLike } from "@flawdot/core-model";
import type { Page } from "playwright-core";
import type { Guard } from "./guard.js";
import { openClosedDetails, readRenderedPage } from "./in-page/rendered-links.js";
import { RENDERED_LIMITS, parseRenderedReport, type RenderedReport } from "./rendered-raw.js";

/** The controls that say, in their own markup, that they open a menu and have not opened it yet. */
const MENU_TRIGGERS =
  '[aria-expanded="false"]:is([aria-haspopup="true"], [aria-haspopup="menu"]):not(input):not([type="submit"])';
/** The most `<details>` opened and the most controls passed over by the mouse in one page. */
export const MAX_DETAILS = 50;
export const MAX_TRIGGERS = 20;
/** The time that the menus may take in all, and the wait of each control (it must be seen to be hovered). */
export const MENU_BUDGET_MS = 3000;
const HOVER_TIMEOUT_MS = 500;
/** A menu that opens with a transition has its links a moment after the mouse arrives. */
const SETTLE_AFTER_HOVER_MS = 120;

/**
 * The links of the drawn page and of the menus that it opens with no risk: the closed `<details>` are opened, and the
 * mouse is moved over each control that says it opens a menu (`aria-expanded="false"` with `aria-haspopup`), one at a
 * time, reading the links again each time, because a menu closes when the mouse leaves it. It never clicks, never
 * touches a field or a submit button, and what a page does in answer is stopped by the guard of the origin (only
 * a GET of the same site passes). A control that cannot be hovered (hidden, covered, gone) is skipped. What opens only
 * with a click, with no sign of it in the markup, is not opened.
 */
export async function readWithMenus(
  page: Page,
  options: { guard: Guard; signal: AbortSignalLike; budgetMs?: number },
): Promise<RenderedReport> {
  const { guard, signal } = options;
  // A page that builds the content of a `<details>` when it opens (the `toggle` event) does it a moment after.
  const opened = await guard(page.evaluate(openClosedDetails, MAX_DETAILS));
  if (opened > 0) await page.waitForTimeout(SETTLE_AFTER_HOVER_MS);
  const first = parseRenderedReport(await guard(page.evaluate(readRenderedPage, RENDERED_LIMITS)));
  const links = new Set(first.links);

  const started = Date.now();
  const budget = options.budgetMs ?? MENU_BUDGET_MS;
  const handles = (await guard(page.locator(MENU_TRIGGERS).elementHandles())).slice(
    0,
    MAX_TRIGGERS,
  );
  const quiet = { ...RENDERED_LIMITS, maxHtml: 0 }; // only the links, not the page again
  try {
    for (const handle of handles) {
      if (Date.now() - started > budget) break;
      try {
        if (!(await handle.isVisible())) continue;
        await handle.hover({ timeout: HOVER_TIMEOUT_MS });
        await page.waitForTimeout(SETTLE_AFTER_HOVER_MS);
        const seen = parseRenderedReport(await guard(page.evaluate(readRenderedPage, quiet)));
        for (const link of seen.links) {
          if (links.size >= RENDERED_LIMITS.maxLinks) break;
          links.add(link);
        }
      } catch (error) {
        // A control that cannot be hovered is skipped; the stop of the whole read, and a real error of ours, are not.
        if (signal.aborted || isFlawDotError(error)) throw error;
      }
    }
  } finally {
    await Promise.allSettled(handles.map((handle) => handle.dispose()));
  }
  return { links: [...links], html: first.html };
}
