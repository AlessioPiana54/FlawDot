import type { Frame, Page } from "playwright-core";
import { sessionStateSchema, type OriginEntry, type SessionState } from "@flawdot/core-model";
import { readSessionStorage } from "./in-page/session-storage.js";

// The session storage is not in the `storageState` of Playwright: it lives in the tab, and is gone when the tab closes. The
// login window reads it from the pages while they are open, and a capture puts it back when its page starts.

export type StoredItems = NonNullable<OriginEntry["sessionStorage"]>;

/** What a page gave as its session storage, if it is something that a login may hold; a page can give anything. */
export function acceptItems(origin: string, items: unknown): StoredItems | undefined {
  const checked = sessionStateSchema.safeParse({
    cookies: [],
    origins: [{ origin, localStorage: [], sessionStorage: items }],
  });
  return checked.success ? checked.data.origins[0]?.sessionStorage : undefined;
}

/**
 * What a report of a page is worth: its items, if the origin that the page named is the origin of the frame that is heard
 * now. A page that went to another origin before it was heard must not speak for the new one.
 */
export function acceptReport(
  heardAt: string | undefined,
  claimed: unknown,
  items: unknown,
): { origin: string; items: StoredItems } | undefined {
  if (heardAt === undefined || heardAt !== claimed) return undefined;
  const accepted = acceptItems(heardAt, items);
  return accepted === undefined ? undefined : { origin: heardAt, items: accepted };
}

/** The origin of a frame, or nothing for a page that has none (a blank page, a document that is not http). */
export function httpOriginOf(frame: Frame): string | undefined {
  try {
    const url = new URL(frame.url());
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The session storage of every origin that the open pages show, read in the pages. A tab has one storage for each origin,
 * so one frame of each origin is enough. A page that is closing, or a frame that went away, gives nothing. Several tabs of
 * one origin have each their own storage: their items are put together, the last tab read having the last word.
 */
export async function readOpenPages(pages: readonly Page[]): Promise<Map<string, StoredItems>> {
  const found = new Map<string, StoredItems>();
  for (const page of pages) {
    const seen = new Set<string>();
    for (const frame of page.frames()) {
      const origin = httpOriginOf(frame);
      if (origin === undefined || seen.has(origin)) continue;
      seen.add(origin);
      try {
        const items = acceptItems(origin, await frame.evaluate(readSessionStorage));
        // A frame that moved to another origin while it was read gave the items of the old one.
        if (items === undefined || httpOriginOf(frame) !== origin) continue;
        const merged = new Map((found.get(origin) ?? []).map((item) => [item.name, item.value]));
        for (const item of items) merged.set(item.name, item.value);
        found.set(
          origin,
          [...merged].map(([name, value]) => ({ name, value })),
        );
      } catch {
        // The frame went away while it was read: what was read before stands.
      }
    }
  }
  return found;
}

/** The state with the session storage that was read put in the entry of its origin (an entry is made for an origin that has none). */
export function withSessionStorage(
  state: SessionState,
  found: ReadonlyMap<string, StoredItems>,
): SessionState {
  if (found.size === 0) return state;
  const origins = state.origins.map((entry) => {
    const items = found.get(entry.origin);
    return items === undefined ? entry : { ...entry, sessionStorage: items };
  });
  for (const [origin, items] of found) {
    if (!origins.some((entry) => entry.origin === origin)) {
      origins.push({ origin, localStorage: [], sessionStorage: items });
    }
  }
  return { ...state, origins };
}

/** The saved login as Playwright takes it: it has no place for the session storage, which is put back by a script. */
export function forPlaywright(state: SessionState): {
  cookies: SessionState["cookies"];
  origins: Omit<OriginEntry, "sessionStorage">[];
} {
  return {
    cookies: state.cookies,
    origins: state.origins.map(({ sessionStorage: _kept, ...entry }) => entry),
  };
}

/** What the script of a capture needs: the items of each origin that has some. */
export function sessionStorageToRestore(
  state: SessionState,
): { origin: string; items: StoredItems }[] {
  return state.origins.flatMap((entry) =>
    entry.sessionStorage === undefined || entry.sessionStorage.length === 0
      ? []
      : [{ origin: entry.origin, items: entry.sessionStorage }],
  );
}
