import type { Browser, BrowserContext } from "playwright-core";
import {
  FlawDotError,
  type AbortSignalLike,
  type SessionState,
  type Viewport,
} from "@flawdot/core-model";
import { restoreSessionStorage } from "./in-page/session-storage.js";
import { forPlaywright, sessionStorageToRestore } from "./session-storage.js";
import { contextOptionsFor } from "./viewports.js";

/**
 * Opens a browser context for one page of work and closes it when the work ends, however it ends. Playwright closes a
 * context once: a second `close()` returns at once, before the first has finished. So the first close is kept, and
 * everyone who needs the context gone waits for that one.
 */
export async function withContext<T>(
  browser: Browser,
  viewport: Viewport,
  signal: AbortSignalLike,
  work: (context: BrowserContext) => Promise<T>,
  /** A saved login of the site: the context starts with its cookies and local storage, as if the user was logged in. */
  login?: SessionState,
): Promise<T> {
  const context = await browser.newContext({
    ...contextOptionsFor(viewport),
    ...(login === undefined ? {} : { storageState: forPlaywright(login) }),
    colorScheme: "light",
    reducedMotion: "reduce",
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  let closing: Promise<void> | undefined;
  const close = (): Promise<void> => (closing ??= context.close());
  // Closing the context makes every call that is waiting on the page fail; the error is then CANCELLED. A close
  // that fails has nothing to report: the capture's own result or error matters more.
  const closeOnAbort = (): void => {
    close().catch(() => undefined);
  };
  signal.addEventListener("abort", closeOnAbort, { once: true });
  try {
    // A signal that fired while the browser was starting reached no listener, so look again now that one is set.
    if (signal.aborted) throw new FlawDotError("CANCELLED", "The capture was cancelled.");
    // The session storage is not in what Playwright restores: a script puts it back before the page starts.
    const sessionItems = login === undefined ? [] : sessionStorageToRestore(login);
    if (sessionItems.length > 0) await context.addInitScript(restoreSessionStorage, sessionItems);
    return await work(context);
  } finally {
    signal.removeEventListener("abort", closeOnAbort);
    await close().catch(() => undefined);
  }
}
