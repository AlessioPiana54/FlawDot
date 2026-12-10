import type { Route } from "playwright-core";

/** The most redirects that a read goes through: as many as discovery follows for a page that it downloads. */
export const MAX_REDIRECTS = 5;

const noop = (): undefined => undefined;
const isRedirect = (status: number): boolean => status >= 300 && status < 400;

function parseWeb(text: string): URL | null {
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}

const onOrigin = (url: URL, origin: string): boolean =>
  url.origin === origin && url.username === "" && url.password === "";

/**
 * The handler of the requests of a browser context that keeps its pages on one origin: a page (a document, the first one
 * or one in an iframe) may only be on `origin`, and so may every address a redirect goes to. What a page fetches as a
 * part of itself (a script, an image, a font, a call of the page) is not a page, and goes through, as in any capture. A
 * navigation that would leave the origin, or that is not a GET, is aborted before a request is sent: with an error for
 * the reader that asked for it, and quietly (the page stays where it is) for one that a script of the page started.
 *
 * Chromium follows a redirect by itself and shows the next hop to no handler, so a redirect is never given to it. The
 * handler asks for the page without following redirects, and what it was told is what the browser gets: a page is shown
 * as it was asked, once. An answer that redirects to a place on the origin is not shown at all: the navigation of the
 * page itself is aborted and `followed` is told where it goes, so that whoever started it navigates there (which comes back
 * to this handler, hop by hop). A redirect of a frame inside the page is aborted and nobody follows it. So no request can
 * differ between the one that was looked at and the one that was made, and none can go elsewhere.
 */
export function routeWithinOrigin(
  origin: string,
  hooks: {
    /** Where a redirect that the handler stopped goes, for the navigation of the page itself. */
    followed(target: string): void;
    /** Whether the reader is navigating now (and waits for an answer), and not a script of the page. */
    asked(): boolean;
  },
): (route: Route) => Promise<void> {
  /** A navigation that is stopped: the reader that asked for it gets an error, a script of the page is only ignored. */
  const stop = (route: Route): Promise<void> =>
    route.abort(hooks.asked() ? "blockedbyclient" : "aborted").catch(noop);
  return async (route) => {
    const request = route.request();
    if (request.resourceType() !== "document") {
      await route.continue().catch(noop);
      return;
    }
    const asked = parseWeb(request.url());
    if (asked === null) {
      await route.continue().catch(noop); // about:blank, data: and the like never leave the machine
      return;
    }
    // Only GET: a page that submits a form to itself is not read, and a redirect never has to keep a method or a body.
    if (!onOrigin(asked, origin) || request.method() !== "GET") {
      await stop(route);
      return;
    }
    try {
      const answer = await route.fetch({ maxRedirects: 0 });
      const location = isRedirect(answer.status()) ? answer.headers()["location"] : undefined;
      if (location === undefined) {
        await route.fulfill({ response: answer });
        return;
      }
      const next = URL.canParse(location, asked) ? parseWeb(new URL(location, asked).href) : null;
      if (next === null || !onOrigin(next, origin)) {
        await stop(route);
        return;
      }
      if (request.frame().parentFrame() === null) hooks.followed(next.href);
      await route.abort("aborted").catch(noop);
    } catch {
      await route.abort("failed").catch(noop);
    }
  };
}
