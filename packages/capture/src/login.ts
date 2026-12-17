import { chromium, type Browser, type Page } from "playwright-core";
import {
  FlawDotError,
  SESSION_LIMITS,
  hasSessionContent,
  httpUrlSchema,
  originOf,
  parseOrThrow,
  sessionForOrigin,
  sessionStateSchema,
  type ArtifactStore,
  type LoginSession,
  type SessionState,
} from "@flawdot/core-model";
import { LAUNCH_FAILED } from "./browser-provider.js";
import { deadlineSignal } from "./deadline.js";
import { reportSessionStorage } from "./in-page/session-storage.js";
import {
  acceptReport,
  httpOriginOf,
  readOpenPages,
  withSessionStorage,
  type StoredItems,
} from "./session-storage.js";

/** How long the window may stay open waiting for the user. The end of this time saves what the site kept so far. */
export const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;
/** How often what the browser holds is read while the window is open. */
const LOGIN_READ_EVERY_MS = 3000;
/** The name under which the login window gives its pages a function to report their session storage, and how often they look. */
const REPORT_BINDING = "__flawdotReportSessionStorage";
const REPORT_EVERY_MS = 250;

/** Whether a login can be saved: it is of the shape of one and its file is not over the top. */
const fits = (state: SessionState): boolean =>
  sessionStateSchema.safeParse(state).success &&
  JSON.stringify(state).length <= SESSION_LIMITS.totalChars;

/** The state without the IndexedDB: a site that keeps a lot there still has the rest of its login saved. */
const withoutIndexedDb = (state: SessionState): SessionState => ({
  ...state,
  origins: state.origins.map(({ indexedDB: _dropped, ...entry }) => entry),
});

export interface LoginSessionDeps {
  /** Starts a browser that the user can see. A test gives one without a window and drives it with `actAsUser`. */
  launch: () => Promise<Browser>;
  artifacts: Pick<ArtifactStore, "saveSession">;
  /** Only tests change it, to see the end of the time without waiting for it. */
  timeoutMs?: number;
  /** Only tests use it: it stands for the user. When it returns, the user has closed the window. */
  actAsUser?: (page: Page) => Promise<void>;
}

/** A Chromium with a window, which is not the shared browser of the captures: that one has none and is never closed by a user. */
export function launchVisibleChromium(): Promise<Browser> {
  return chromium.launch({ headless: false }).catch((error: unknown) => {
    throw new FlawDotError("INTERNAL", LAUNCH_FAILED, { cause: error });
  });
}

/**
 * The login by hand: opens a window on the site, the user logs in as they always do, and when they close the window
 * what the browser kept (cookies, local storage, session storage and IndexedDB) is saved for that site. FlawDot types nothing and sees no password. A
 * cancel saves nothing; the end of the time limit saves what there is. The browser is always closed, and nothing here
 * ever puts a cookie, a value or an address with a query into a message.
 */
export function createLoginSession(deps: LoginSessionDeps): LoginSession {
  return {
    async login(target, signal) {
      const url = parseOrThrow(httpUrlSchema, target.url, { what: "address" });
      const origin = originOf(url);
      const cancelled = (): FlawDotError =>
        new FlawDotError("CANCELLED", "The login was cancelled: nothing was saved.");
      if (signal.aborted) throw cancelled();

      const deadline = deadlineSignal(signal, deps.timeoutMs ?? LOGIN_TIMEOUT_MS);
      let browser: Browser | undefined;
      let timer: ReturnType<typeof setInterval> | undefined;
      try {
        browser = await deps.launch();
        // A signal that fired while the browser was starting reached nothing: look again now.
        if (deadline.signal.aborted && !deadline.expired()) throw cancelled();
        // The browser can go away at any time (the user closes it, it crashes): that is watched from the start.
        const gone = new Promise<void>((resolve) => browser?.on("disconnected", () => resolve()));
        const context = await browser.newContext({ viewport: null });
        const page = await context.newPage();

        // What the browser holds is read while the window is still there: after the last window is closed it may be gone.
        // Only what belongs to this site is kept of it and checked: the cookies of other sites (trackers, a single sign-on)
        // can be many or odd, and must not make a good login fail. The last good reading is kept, so a reading that fails
        // (the browser is closing) loses nothing. The readings go one at a time, so an old one never lands after a new one.
        let latest: SessionState | undefined;
        let reading: Promise<void> = Promise.resolve();
        // The session storage lives in the tab and is gone when the tab closes: what was read of each origin is kept.
        const kept = new Map<string, StoredItems>();
        // Only the frames of the site are read: what belongs to another site is dropped at the save anyway.
        const isSite = (frameOrigin: string): boolean =>
          sessionForOrigin(
            { cookies: [], origins: [{ origin: frameOrigin, localStorage: [] }] },
            origin,
          ).origins.length > 0;
        const snapshot = async (): Promise<SessionState> => {
          try {
            return (await context.storageState({ indexedDB: true })) as SessionState;
          } catch {
            // An IndexedDB that cannot be read must not cost the cookies: the reading is made without it.
            return (await context.storageState()) as SessionState;
          }
        };
        const read = (): Promise<void> => {
          reading = reading.then(async () => {
            try {
              const found = await readOpenPages(context.pages(), isSite);
              for (const [site, items] of found) kept.set(site, items);
              const own = sessionForOrigin(withSessionStorage(await snapshot(), kept), origin);
              if (fits(own)) latest = own;
              else if (fits(withoutIndexedDb(own))) latest = withoutIndexedDb(own);
            } catch {
              // The window or the browser is already gone: the reading before this one stands.
            }
          });
          return reading;
        };
        // The pages tell their session storage while they are open; that is kept as soon as it comes.
        await context.exposeBinding(
          REPORT_BINDING,
          ({ frame }, claimed: unknown, items: unknown) => {
            const report = acceptReport(httpOriginOf(frame), claimed, items);
            if (report === undefined) return;
            kept.set(report.origin, report.items);
            void read();
          },
        );
        await context.addInitScript(reportSessionStorage, {
          name: REPORT_BINDING,
          everyMs: REPORT_EVERY_MS,
        });

        // A cookie that a site sets in the background is read soon after, so even a browser that dies loses little.
        timer = setInterval(() => void read(), LOGIN_READ_EVERY_MS);

        const over = new Promise<"closed" | "stopped">((resolve) => {
          let open = 1;
          const watch = (window: Page): void => {
            // A site that sets its cookies on the last page that it shows: the reading is also made when the page moves.
            window.on("framenavigated", (frame) => {
              if (frame === window.mainFrame()) void read();
            });
            window.on("close", () => {
              open -= 1;
              void read().then(() => {
                if (open <= 0) resolve("closed");
              });
            });
          };
          watch(page);
          context.on("page", (other) => {
            open += 1;
            watch(other);
          });
          // The browser went away: what was read stands, once the reading in progress is done.
          void gone.then(() => reading.then(() => resolve("closed")));
          deadline.signal.addEventListener("abort", () => resolve("stopped"), { once: true });
          if (deadline.signal.aborted) resolve("stopped");
        });

        // The first page may fail to load (a site that is down, an address that the user will correct): the window is
        // still the user's, so that is not an error here. A cancel does not wait for the page to load.
        const opening = page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => undefined);
        await Promise.race([opening, over]);
        if (deps.actAsUser !== undefined) {
          await opening; // the stand-in for the user starts when the window has loaded, never on top of that navigation
          await deps.actAsUser(page);
          await page.close().catch(() => undefined);
        }

        const how = await over;
        if (how === "stopped") {
          if (!deadline.expired() || signal.aborted) throw cancelled();
          await read(); // the time is up: what the site kept so far is saved
        }

        if (latest === undefined || !hasSessionContent(latest)) return { saved: false };
        await deps.artifacts.saveSession(target.projectId, latest);
        return { saved: true };
      } catch (error) {
        if (error instanceof FlawDotError) throw error;
        throw new FlawDotError("INTERNAL", "The login window could not be run.", { cause: error });
      } finally {
        clearInterval(timer);
        deadline.dispose();
        await browser?.close().catch(() => undefined);
      }
    },
  };
}
