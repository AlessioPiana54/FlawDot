import { createHash, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { fail } from "./errors.js";

export const SESSION_COOKIE = "flawdot_session";
/** The largest body of a request: nothing of the API is bigger than a settings change. */
export const MAX_BODY_BYTES = 1024 * 1024;

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

/** The same on every response, the ones that are errors included. No `Access-Control-*` is ever sent: there is no CORS. */
export const securityHeaders = (): MiddlewareHandler => async (c, next) => {
  await next();
  c.header("Content-Security-Policy", CSP);
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  c.header("Cross-Origin-Opener-Policy", "same-origin");
  c.header("Cache-Control", "no-store");
};

/** The only two names that this server answers to. A page of another site that points a name at 127.0.0.1 has another `Host`. */
export const allowedHosts = (port: number): ReadonlySet<string> =>
  new Set([`127.0.0.1:${String(port)}`, `localhost:${String(port)}`]);

export const hostGuard = (port: number): MiddlewareHandler => {
  const hosts = allowedHosts(port);
  return async (c, next) => {
    const host = c.req.header("host");
    if (host === undefined || !hosts.has(host.toLowerCase())) {
      return fail(
        c,
        421,
        "INVALID_INPUT",
        "This address is not the one of FlawDot. Open the link that FlawDot printed in the terminal.",
      );
    }
    await next();
  };
};

// Compared as digests of the same length, so that neither the length nor the first different byte shows in the time.
const sameSecret = (given: string, secret: string): boolean =>
  timingSafeEqual(
    createHash("sha256").update(given).digest(),
    createHash("sha256").update(secret).digest(),
  );

const NO_ACCESS =
  "FlawDot did not recognize this browser. Open the link that FlawDot printed in the terminal again.";

/**
 * The link has `?t=<token>`: a GET with the right token gives the browser a cookie and sends it to the same address
 * without the token, so the token is not in the history, the address bar or a `Referer`. Every other request needs the
 * cookie. The cookie is `HttpOnly` (a script of the page cannot read it) and `SameSite=Strict` (another site cannot send it).
 */
export const tokenGate =
  (token: string): MiddlewareHandler =>
  async (c, next) => {
    const url = new URL(c.req.url);
    const offered = url.searchParams.get("t");
    if (offered !== null && c.req.method === "GET") {
      if (!sameSecret(offered, token)) return fail(c, 401, "INVALID_INPUT", NO_ACCESS);
      setCookie(c, SESSION_COOKIE, token, { httpOnly: true, sameSite: "Strict", path: "/" });
      url.searchParams.delete("t");
      // A path that starts with two slashes or a backslash would be a site of another name for the browser: it is one slash.
      const path = `/${url.pathname.replace(/^[/\\]+/, "")}`;
      return c.redirect(`${path}${url.search}`, 303);
    }
    const cookie = getCookie(c, SESSION_COOKIE);
    if (cookie === undefined || !sameSecret(cookie, token)) {
      return fail(c, 401, "INVALID_INPUT", NO_ACCESS);
    }
    await next();
  };

export const PAGE_HEADER = "x-flawdot-page";
export const PAGE_QUERY = "p";

/**
 * The cookie goes to every server on 127.0.0.1, whatever its port, so on its own it does not prove that a request comes
 * from the page of this server. The page has a second secret, which is only in the fragment of the link of the terminal
 * (a browser never sends a fragment to a server), and an `/api` request must carry it too: in a header (`fetch`), or in
 * the address for a GET that cannot set one (the event stream and the pictures). A server of another port has the cookie
 * and nothing else. It is used on the route `/api/*`, so it sees the same path as the router, whatever the spelling.
 */
export const pageGate =
  (secret: string): MiddlewareHandler =>
  async (c, next) => {
    const offered =
      c.req.header(PAGE_HEADER) ??
      (c.req.method === "GET" ? (c.req.query(PAGE_QUERY) ?? undefined) : undefined);
    if (offered === undefined || !sameSecret(offered, secret)) {
      return fail(
        c,
        401,
        "INVALID_INPUT",
        "This request does not come from the page that FlawDot gave. Open the link of the terminal again.",
      );
    }
    await next();
  };

const CHANGES_STATE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * A request that changes something must come from the page of this server. `Origin` is sent by every browser on these
 * methods, so a request without it is not from a page. A request that the browser says is cross-site is refused whatever
 * `Origin` says.
 */
export const originGuard = (port: number): MiddlewareHandler => {
  const origins = new Set([`http://127.0.0.1:${String(port)}`, `http://localhost:${String(port)}`]);
  return async (c, next) => {
    const site = c.req.header("sec-fetch-site");
    if (site !== undefined && site !== "same-origin" && site !== "none") {
      return fail(c, 403, "INVALID_INPUT", "This request comes from another site.");
    }
    if (CHANGES_STATE.has(c.req.method)) {
      const origin = c.req.header("origin");
      if (origin === undefined || !origins.has(origin.toLowerCase())) {
        return fail(
          c,
          403,
          "INVALID_INPUT",
          "This request does not come from the page of FlawDot.",
        );
      }
    }
    await next();
  };
};
