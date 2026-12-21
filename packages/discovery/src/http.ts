import { FlawDotError, originOf, type AbortSignalLike } from "@flawdot/core-model";

/** What a page answered. */
export interface HttpResponse {
  readonly status: number;
  /** The address that was asked. */
  readonly url: string;
  /** The `content-type`, or "" when there is none. */
  readonly contentType: string;
  /** The text of the answer, cut at the size allowed; "" for a redirect and for something that is not text. */
  readonly body: string;
  /** Where a redirect goes, as the server wrote it (it can be relative). */
  readonly location: string | null;
  /** The body was longer than the size allowed. */
  readonly truncated: boolean;
}

/**
 * The one way discovery reaches a site. It sends a GET, never follows a redirect (it gives it, with its `location`),
 * and fails with a `FlawDotError` when there is no answer at all: UNREACHABLE, TIMEOUT or CANCELLED. A status of 4xx or
 * 5xx is an answer. Tests give it a site in memory.
 */
export interface HttpClient {
  get(url: string, signal: AbortSignalLike): Promise<HttpResponse>;
}

export const MAX_HOPS = 5;

/** The error of a search that was stopped by the user. */
export const cancelled = (): FlawDotError =>
  new FlawDotError("CANCELLED", "The search was cancelled.");

/** A 3xx status: the answer says to go somewhere else. */
export const isRedirect = (status: number): boolean => status >= 300 && status < 400;

export type Followed =
  | { readonly kind: "ok"; readonly response: HttpResponse; readonly finalUrl: string }
  /** A redirect leaves the origin. `origin` is where it goes, or null when it goes to something that is not a site. */
  | { readonly kind: "offsite"; readonly origin: string | null };

/**
 * Asks for an address and follows its redirects as long as they stay on `origin`, at most `maxHops` of them. A redirect to
 * another origin (another scheme, host or port, `www` or not) is not followed and is not asked: this is the one place
 * where the rule "discovery never leaves the origin of the project" is kept for redirects. The address of a hop is used
 * as the server wrote it, because a server that sends /a to /a/ must not be sent back to /a.
 */
export async function getSameOrigin(
  http: HttpClient,
  url: string,
  origin: string,
  signal: AbortSignalLike,
  maxHops: number = MAX_HOPS,
): Promise<Followed> {
  let current = url;
  const first = URL.canParse(url) ? new URL(url) : null;
  if (first === null || first.origin !== origin || first.username !== "" || first.password !== "") {
    return {
      kind: "offsite",
      origin: first === null || first.origin === origin ? null : first.origin,
    };
  }
  for (let hop = 0; ; hop += 1) {
    const response = await http.get(current, signal);
    const redirects = isRedirect(response.status) && response.location !== null;
    if (!redirects) return { kind: "ok", response, finalUrl: current };
    if (hop === maxHops) {
      throw new FlawDotError(
        "INVALID_INPUT",
        `${originOf(url)} keeps redirecting: use the address where the page ends up.`,
      );
    }
    let target: URL;
    try {
      target = new URL(response.location ?? "", current);
    } catch {
      return { kind: "offsite", origin: null };
    }
    const web = target.protocol === "http:" || target.protocol === "https:";
    if (!web || target.username !== "" || target.password !== "") {
      return { kind: "offsite", origin: null };
    }
    if (target.origin !== origin) return { kind: "offsite", origin: target.origin };
    // A redirect keeps the fragment of the address when it gives none, as a browser does: the route of a router with a hash.
    if (target.hash === "") target.hash = new URL(current).hash;
    current = target.href;
  }
}
