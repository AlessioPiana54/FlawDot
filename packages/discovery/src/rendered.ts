import {
  isFlawDotError,
  type AbortSignalLike,
  type DiscoveryNote,
  type RenderedLinks,
} from "@flawdot/core-model";
import { cancelled } from "./http.js";
import { MAX_LINKS_PER_PAGE } from "./links.js";
import { normalizeUrl } from "./normalize.js";
import { normalizeLinks } from "./sources.js";

/** Pages of the first level that a search reads in the browser, after the entry. */
export const RENDER_FIRST_LEVEL = 20;
/** Pages one discovery reads in the browser in all, the search and the templates together: the entry, the first level and what is left for the structure. */
export const RENDER_PAGE_CAP = 40;
/** The time that those reads may take in all, as the browser spent it: a page that is slow does not hold the search for long. */
export const RENDER_TOTAL_MS = 90_000;

/**
 * The note for the pages that asked for a login while they were read: what is behind a login is not found until the
 * user logs in (the saved login is then used by the reads of the browser) and searches again.
 */
export const loginNote = (count: number): DiscoveryNote => ({
  code: "login_required",
  message: `${String(count)} pages ask for a login: what is behind it was not found. Log in, then search again.`,
  count,
});

/** A page as the browser drew it, judged by the rules of discovery. */
export interface RenderedRead {
  /** On the origin, normalized: where the page ended. */
  readonly finalUrl: string;
  /** The pages of the site that it links to: normalized, in order, with no duplicate. */
  readonly links: string[];
  /** The drawn page as HTML, when it is not too large. */
  readonly html: string | undefined;
}

export interface RenderSession {
  /** How many reads were started, a failed one too. */
  readonly reads: number;
  /** How many of the pages that were read asked for a login (a login page, a 401 or 403, or a login over the page). */
  readonly logins: number;
  /** Whether there is room, in the number of pages and in time, for another read. */
  canRead(): boolean;
  /** How many more pages can be read: 0 when the time is gone. */
  remaining(): number;
  /**
   * Reads a page in the browser. Null for anything that goes wrong (no answer, a page that needs a login, one that ended
   * outside the origin, no room left), and then its links are not used. Only a cancel throws, as for a page that is
   * downloaded. The page is judged like an answer of {@link getSameOrigin}: where it ended must be on the origin (the rule
   * of {@link normalizeUrl}), and the links go through the one rule that every link goes through.
   */
  read(url: string, origin: string, signal: AbortSignalLike): Promise<RenderedRead | null>;
}

/**
 * The reads of one discovery in a browser, with a limit on how many and on how long: the first level of a site that
 * builds its links with JavaScript, and the pages that are read afterwards to see their structure, share it, so the
 * whole search cannot take for ever whatever the site. The time counts what the reads took (each read is measured), and
 * not the clock from when the session was made, so that the time between two reads is not charged.
 */
export function createRenderSession(
  port: RenderedLinks,
  options: {
    pageCap?: number;
    totalMs?: number;
    now?: () => number;
    /** Told after each read is started: how many of the most that there can be. */
    onRead?: (done: number, total: number) => void;
  } = {},
): RenderSession {
  const pageCap = options.pageCap ?? RENDER_PAGE_CAP;
  const totalMs = options.totalMs ?? RENDER_TOTAL_MS;
  const now = options.now ?? ((): number => performance.now());
  let reads = 0;
  let spent = 0;
  const logins = new Set<string>();
  const canRead = (): boolean => reads < pageCap && spent < totalMs;

  return {
    get reads() {
      return reads;
    },
    get logins() {
      return logins.size;
    },
    canRead,
    remaining: () => (canRead() ? pageCap - reads : 0),
    async read(url, origin, signal) {
      if (signal.aborted) throw cancelled();
      if (!canRead()) return null;
      reads += 1;
      options.onRead?.(reads, pageCap);
      const started = now();
      let page;
      try {
        page = await port.get(url, signal);
      } catch (error) {
        if (signal.aborted || (isFlawDotError(error) && error.code === "CANCELLED")) {
          throw cancelled();
        }
        if (isFlawDotError(error) && error.code === "LOGIN_REQUIRED") logins.add(url);
        return null;
      } finally {
        spent += now() - started;
      }
      const finalUrl = normalizeUrl(page.finalUrl, page.finalUrl, origin);
      if (finalUrl === null) return null;
      return {
        finalUrl,
        links: normalizeLinks(page.links.slice(0, MAX_LINKS_PER_PAGE), finalUrl, origin),
        html: page.html,
      };
    },
  };
}
