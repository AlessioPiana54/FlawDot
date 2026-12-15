import {
  DEFAULT_VIEWPORTS,
  FlawDotError,
  httpUrlSchema,
  isFlawDotError,
  originOf,
  parseOrThrow,
  type RenderedLinks,
  type SessionState,
} from "@flawdot/core-model";
import type { Response } from "playwright-core";
import type { BrowserProvider } from "./browser-provider.js";
import { withContext } from "./context.js";
import { deadlineSignal } from "./deadline.js";
import { createGuard } from "./guard.js";
import { readRenderedPage } from "./in-page/rendered-links.js";
import { checkArrival, finalUrlFor } from "./navigation.js";
import { toFlawDotError } from "./navigation-errors.js";
import { RENDERED_LIMITS, parseRenderedReport, type RenderedReport } from "./rendered-raw.js";
import { MAX_REDIRECTS, routeWithinOrigin } from "./same-origin-route.js";
import { stabilize } from "./stabilize.js";

/** A page that takes longer than this, from the start to the last link, is not read: a search reads many. */
export const RENDERED_PAGE_TIMEOUT_MS = 10_000;
/** A page that builds its links after it loads is waited for until the network goes quiet, no longer than this. */
const RENDERED_QUIET_NETWORK_MS = 3000;
const VIEWPORT = DEFAULT_VIEWPORTS.desktop;
/** A page that replaces itself by another more than this many times while it is read is not read. */
const MAX_SELF_NAVIGATIONS = 3;

/**
 * Whether a browser error says that the page was replaced by another while a call was waiting on it. The error can come
 * before the browser has told the new address or the load, so the message is looked at too.
 */
const replacedByNavigation = (error: unknown): boolean =>
  error instanceof Error &&
  (error.message.includes("Execution context was destroyed") ||
    error.message.includes("frame was detached"));

export interface RenderedLinksDeps {
  /** The browser that the captures use too: it is shared and it belongs to whoever made it, who closes it. */
  browser: BrowserProvider;
  /** Only tests change these, to see a deadline or a page that never goes quiet without waiting for it. */
  pageTimeoutMs?: number;
  quietNetworkMs?: number;
  /**
   * The login saved for the site of an address, if any: the pages of a site that needs a login are read as a user who
   * is logged in sees them. It gives only what belongs to the origin (the composition root asks the store).
   */
  loginFor?: (origin: string) => Promise<SessionState | undefined>;
}

/**
 * The reader of pages as a browser draws them, for discovery: opens the page in a browser context of its own (one for
 * each page, closed before it returns and when it is aborted), waits for the page to settle like a capture does, and
 * gives the `href` of its links, where it ended and, if it is not too large, the page as HTML. It reads and does nothing
 * else: it does not click, fill a form or answer a banner. It never leaves the origin of the address (a redirect, a script
 * or a frame that goes elsewhere is stopped before a request is sent), and the whole read has a limit of time.
 */
export function createRenderedLinks(deps: RenderedLinksDeps): RenderedLinks {
  const timeout = deps.pageTimeoutMs ?? RENDERED_PAGE_TIMEOUT_MS;
  return {
    async get(address, signal) {
      const url = parseOrThrow(httpUrlSchema, address, { what: "address" });
      const origin = originOf(url);
      if (signal.aborted) throw new FlawDotError("CANCELLED", "The search was cancelled.");
      const deadline = deadlineSignal(signal, timeout);
      try {
        const login = await deps.loginFor?.(origin);
        const browser = await deps.browser.get();
        return await withContext(
          browser,
          VIEWPORT,
          deadline.signal,
          async (context) => {
            context.setDefaultTimeout(timeout);
            // A redirect is never shown to the browser: the handler tells where it goes and the page is asked there.
            const redirect: { to: string | undefined } = { to: undefined };
            let asking = false; // the reader is navigating, and not a script of the page
            await context.route(
              "**/*",
              routeWithinOrigin(origin, {
                followed: (target) => {
                  redirect.to = target;
                },
                asked: () => asking,
              }),
            );
            const page = await context.newPage();
            const guard = createGuard(url, timeout);

            /** Goes to an address and follows its redirects, which the handler never shows to the browser, one hop at a time. */
            const navigate = async (first: string): Promise<Response | null> => {
              asking = true;
              try {
                for (let target = first, hops = 0; ; hops += 1) {
                  redirect.to = undefined;
                  try {
                    return await page.goto(target, { timeout, waitUntil: "load" });
                  } catch (error) {
                    if (redirect.to === undefined) throw error;
                    if (hops >= MAX_REDIRECTS) {
                      throw new FlawDotError(
                        "INVALID_INPUT",
                        `${origin} keeps redirecting: use the address where the page ends up.`,
                      );
                    }
                    target = redirect.to;
                  }
                }
              } finally {
                asking = false;
              }
            };
            /** A login page, an answer that is not a page or an error status: said before the page is scrolled. */
            const arrive = async (response: Response | null): Promise<void> => {
              await checkArrival(page, response, url, guard);
              if (response !== null && response.status() >= 400) {
                throw new FlawDotError("INVALID_INPUT", `${origin} answered with an error status.`);
              }
            };

            // The documents that load in the page: a script that sends the page somewhere else makes one more.
            let loads = 0;
            page.on("load", () => {
              loads += 1;
            });

            // The answer to look at the first time round, and each time that the page was replaced by another.
            let arriving: Response | null = await navigate(url);
            let report: RenderedReport | undefined;
            for (let round = 0; report === undefined; round += 1) {
              if (redirect.to !== undefined) {
                // A script of the page went to an address that redirects: the handler stopped it, so go where it leads.
                arriving = await navigate(redirect.to);
              }
              const seen = loads;
              const before = page.url();
              try {
                await arrive(arriving);
                arriving = null;
                await stabilize(page, {
                  guard,
                  quietNetworkMs: deps.quietNetworkMs ?? RENDERED_QUIET_NETWORK_MS,
                  screenHeight: VIEWPORT.height,
                  limitHeight: VIEWPORT.height * 3,
                });
                await checkArrival(page, null, url, guard); // a single-page app can send the visitor to its login after the load
                // A navigation that was stopped leaves the browser on its own error page.
                if (!/^https?:\/\//i.test(page.url())) {
                  throw new FlawDotError(
                    "UNREACHABLE",
                    `${origin} sent the browser to a place it cannot open.`,
                  );
                }
                report = parseRenderedReport(
                  await guard(page.evaluate(readRenderedPage, RENDERED_LIMITS)),
                );
              } catch (error) {
                // What was read is lost when the page was replaced by another while it was read: that is not an error of the page.
                // A real error (ours) stays. A browser error is the page replaced by another: that one has an address before it has loaded.
                if (
                  isFlawDotError(error) ||
                  (!replacedByNavigation(error) &&
                    loads === seen &&
                    redirect.to === undefined &&
                    page.url() === before)
                ) {
                  throw error;
                }
              }
              const moved = loads !== seen || redirect.to !== undefined;
              if (!moved && report !== undefined) break;
              report = undefined;
              if (round >= MAX_SELF_NAVIGATIONS) {
                throw new FlawDotError(
                  "INVALID_INPUT",
                  `${origin} keeps sending the page somewhere else by itself.`,
                );
              }
              await page.waitForLoadState("load").catch(() => undefined); // let the new page settle
            }
            return {
              links: report.links,
              finalUrl: finalUrlFor(url, page.url()) ?? url,
              ...(report.html === null ? {} : { html: report.html }),
            };
          },
          login,
        );
      } catch (error) {
        // The deadline closes the context, and what was waiting on it fails: say that the time ran out, not that it was cancelled.
        if (deadline.expired() && !signal.aborted) {
          throw new FlawDotError("TIMEOUT", `${origin} did not finish loading in time.`, {
            cause: error,
          });
        }
        throw toFlawDotError(error, { url, signal, phase: "loading" });
      } finally {
        deadline.dispose();
      }
    },
  };
}
