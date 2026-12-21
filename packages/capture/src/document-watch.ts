import type { Page, Request, Response } from "playwright-core";

/** Answers that end a navigation without a new document: the browser stays on the page it had. */
const NO_DOCUMENT: ReadonlySet<number> = new Set([204, 205]);

/**
 * What the capture knows of the documents of a page: a script of the page can replace it by another (`location.replace`,
 * a form it submits, a reload) at any time, also in the middle of a call to the page. A route of history
 * (`history.pushState`) is not a new document and is not seen here: the address of the page tells it.
 */
export interface DocumentWatch {
  /** How many times the page has started to load a document: it changes when the page is being replaced. */
  changes(): number;
  /**
   * The answer of the document that the newest navigation loaded, once it has loaded; or null when that navigation
   * ended with no new document (it failed, it was a download or a 204). With no navigation pending, it gives the answer of
   * the last document that loaded, or waits for the page to be loaded and has no answer to give.
   */
  settled(): Promise<Response | null>;
}

interface Pending {
  request: Request;
  /** How many documents had loaded when it started: the next load is its own. */
  loadsBefore: number;
  done: Promise<Response | null>;
  finish(answer: Promise<Response | null> | null): void;
}

/** Starts watching `page`. It must be called before the page is asked for, so that no navigation is missed. */
export function watchDocuments(page: Page): DocumentWatch {
  let changes = 0;
  let loads = 0;
  let pending: Pending | undefined;
  // The answer of the newest document that has loaded: a page that replaced itself and finished loading before anyone
  // asked still has its answer looked at (a 401 or an answer that is not a page), never "no answer".
  let last: Promise<Response | null> | undefined;

  /** A navigation of the page itself, not of one of its frames. A request that has no frame (a worker) is not one. */
  const ofThePage = (request: Request): boolean => {
    try {
      return request.isNavigationRequest() && request.frame() === page.mainFrame();
    } catch {
      return false;
    }
  };
  const end = (answer: Promise<Response | null> | null): void => {
    const current = pending;
    pending = undefined;
    if (current !== undefined) last = answer ?? Promise.resolve(null);
    current?.finish(answer);
  };

  page.on("request", (request) => {
    if (!ofThePage(request)) return;
    changes += 1;
    let finish: Pending["finish"] = () => undefined;
    const done = new Promise<Response | null>((resolve) => {
      finish = (answer) => resolve(answer ?? null);
    });
    const previous = pending;
    pending = { request, loadsBefore: loads, done, finish };
    // The next hop of a redirect: whoever waits on the first hop gets the answer of the last one.
    previous?.finish(done);
  });
  page.on("load", () => {
    loads += 1;
    // An answer that can no longer be read (the page was closed) is no answer: nothing is left to fail unseen.
    if (pending !== undefined && loads > pending.loadsBefore) {
      end(pending.request.response().catch(() => null));
    }
  });
  page.on("requestfailed", (request) => {
    if (request === pending?.request) end(null);
  });
  page.on("requestfinished", (request) => {
    if (request !== pending?.request) return;
    void request.response().then(
      (answer) => {
        if (request === pending?.request && answer !== null && NO_DOCUMENT.has(answer.status())) {
          end(null);
        }
      },
      () => undefined, // the page was closed: whoever waits is ended by the close
    );
  });

  return {
    changes: () => changes,
    settled: () => pending?.done ?? last ?? page.waitForLoadState("load").then(() => null),
  };
}
