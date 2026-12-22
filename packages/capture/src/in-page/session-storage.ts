/// <reference lib="dom" />

// These functions run INSIDE the page: Playwright sends their source text to the browser, so each may use only its own
// body (no import, no outer name). The scripts of the page may overwrite methods of `sessionStorage` (for example
// `sessionStorage.getItem = ...`), so the methods are taken from `Storage.prototype`.

/** The items of the session storage of this page, as `{ name, value }`. A storage that cannot be read gives none. */
export function readSessionStorage(): { name: string; value: string }[] {
  const items: { name: string; value: string }[] = [];
  try {
    const length = Object.getOwnPropertyDescriptor(Storage.prototype, "length")?.get?.call(
      sessionStorage,
    ) as number;
    for (let index = 0; index < length; index += 1) {
      const name = Storage.prototype.key.call(sessionStorage, index);
      if (name === null) continue;
      const value = Storage.prototype.getItem.call(sessionStorage, name);
      if (value !== null) items.push({ name, value });
    }
  } catch {
    // A page with no session storage (a sandboxed frame) has nothing to give.
  }
  return items;
}

/**
 * Before the page starts: puts the saved items of this origin in its session storage, for the items that it does not
 * have already (a page that was loaded again keeps what it wrote, a refreshed token is not taken back). "www" is not a
 * difference, as everywhere else for a login. A document of another origin, a frame of another site and a blank page
 * get nothing.
 */
export function restoreSessionStorage(
  saved: { origin: string; items: { name: string; value: string }[] }[],
): void {
  try {
    const plain = (origin: string): string => origin.replace("://www.", "://");
    const here = plain(location.origin);
    for (const entry of saved) {
      if (plain(entry.origin) !== here) continue;
      for (const { name, value } of entry.items) {
        if (Storage.prototype.getItem.call(sessionStorage, name) === null) {
          Storage.prototype.setItem.call(sessionStorage, name, value);
        }
      }
    }
  } catch {
    // A document that has no session storage has nothing to restore into.
  }
}

/**
 * Before the page starts, in the window of the login: tells the window the items of the session storage of this page when
 * the page loads and whenever they change (looked at every `everyMs` milliseconds), and once more when the page is hidden
 * or leaves. The window cannot read them when it is closed (the tab and its storage are gone), and a call made by a page
 * that is leaving is often lost: what the page said while it was alive is what is kept. The origin goes with the items, so the window can tell a report from the page that
 * it came from. `name` is the function that the window gave to the page. The loop that reads the items repeats the one of `readSessionStorage` on purpose: an init script
 * is sent as text and cannot call another function.
 */
export function reportSessionStorage(options: { name: string; everyMs: number }): void {
  const report = (window as unknown as Record<string, unknown>)[options.name];
  if (typeof report !== "function") return;
  let last = "";
  const send = (): void => {
    try {
      const items: { name: string; value: string }[] = [];
      const length = Object.getOwnPropertyDescriptor(Storage.prototype, "length")?.get?.call(
        sessionStorage,
      ) as number;
      for (let index = 0; index < length; index += 1) {
        const itemName = Storage.prototype.key.call(sessionStorage, index);
        if (itemName === null) continue;
        const value = Storage.prototype.getItem.call(sessionStorage, itemName);
        if (value !== null) items.push({ name: itemName, value });
      }
      const now = JSON.stringify(items);
      if (now === last) return;
      last = now;
      void (report as (origin: string, items: unknown) => Promise<void>)(location.origin, items);
    } catch {
      // A page with no session storage, or one that is going away: there is nothing to tell.
    }
  };
  setInterval(send, options.everyMs);
  addEventListener("pagehide", send);
  addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") send();
  });
}
