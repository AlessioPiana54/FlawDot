import { httpUrlSchema } from "@flawdot/core-model";
import type { Guard } from "./guard.js";
import { countDeclaredLanguages } from "./in-page/languages.js";
import { countLoginPasswordFields, countModalPasswordFields } from "./in-page/login-form.js";
import { loginRequired, notAWebPage } from "./navigation-errors.js";

// What the capture decides about where a navigation ended, from facts the browser gives: the status and type of the
// answer, and the address the page is at. Nothing here fills a form or clicks.

/**
 * The path segments that mean a login page. A segment is compared whole, so `/auth` is a login and `/authors` is
 * not. The case, an extension (`login.html`) and the difference between `-` and `_` do not matter.
 */
const LOGIN_SEGMENTS: ReadonlySet<string> = new Set([
  "login",
  "log-in",
  "signin",
  "sign-in",
  "signon",
  "sign-on",
  "auth",
  "authenticate",
  "sso",
]);

function parse(url: string): URL | undefined {
  return URL.canParse(url) ? new URL(url) : undefined;
}

function normalizeSegment(segment: string): string {
  return segment
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, "")
    .replaceAll("_", "-");
}

export function looksLikeLoginPath(url: string): boolean {
  const parsed = parse(url);
  if (parsed === undefined) return false;
  return parsed.pathname
    .split("/")
    .some((segment) => LOGIN_SEGMENTS.has(normalizeSegment(segment)));
}

/**
 * What may be a language at the start of a path: `/en`, `/it`, `/en-US`, `/pt-br`. Two letters, so `/faq` is not one.
 * Whether it is one is decided from data (`differingLanguagePrefixes`, `isKnownLanguage`, the page itself).
 */
const LANGUAGE_PREFIX = /^\/[a-z]{2}(?:-[a-z]{2,4})?(?=\/|$)/;

/**
 * The place of an address for the question "did the browser go somewhere else": no scheme, no `www`, no query, no
 * prefix that may be a language. Two addresses that have the same place differ at most in such a prefix (`/` and
 * `/en/`, or `/` and `/ai`); `checkArrival` then asks whether it really is a language.
 */
function placeOf(url: URL): string {
  const path = url.pathname.toLowerCase().replace(/\/+$/, "").replace(LANGUAGE_PREFIX, "");
  return `${url.host.replace(/^www\./i, "").toLowerCase()}${path}`;
}

/**
 * Whether the browser ended at another page than the one asked for, by the addresses alone. The query, the hash, a
 * final slash, `http` against `https`, a `www` in front of the host and a prefix that may be a language are not another
 * page here. An address that cannot be read is not "moved", so nothing is called a login by mistake.
 */
export function movedToOtherPath(requested: string, landed: string): boolean {
  const asked = parse(requested);
  const reached = parse(landed);
  if (asked === undefined || reached === undefined) return false;
  return placeOf(asked) !== placeOf(reached);
}

/**
 * The prefixes that may be a language and are not the same in the two addresses, in lower case: `["en"]` for `/` and
 * `/en/`, `["it", "en"]` for `/it/` and `/en/`. A prefix that is the same in both is no difference, whatever it is.
 */
export function differingLanguagePrefixes(requested: string, landed: string): string[] {
  const asked = parse(requested);
  const reached = parse(landed);
  if (asked === undefined || reached === undefined) return [];
  const prefixOf = (url: URL): string =>
    LANGUAGE_PREFIX.exec(url.pathname.toLowerCase())?.[0].slice(1) ?? "";
  const [from, to] = [prefixOf(asked), prefixOf(reached)];
  return from === to ? [] : [from, to].filter((prefix) => prefix !== "");
}

const LANGUAGE_NAMES = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/**
 * Whether a code is a language that exists (`en`, `pt-br`), by the language data of ICU that Node carries: `ai`, `go`
 * and `xx` are not, so `/ai` is a page and never a language, whatever the page says.
 */
export function isKnownLanguage(code: string): boolean {
  try {
    return code !== "" && LANGUAGE_NAMES.of(code) !== undefined;
  } catch {
    return false; // a code that is not even well formed
  }
}

/** A page: HTML, or no type at all (the browser then works it out). A PDF, JSON or an image is not. */
export function isHtmlType(contentType: string | undefined): boolean {
  const type = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return type === "" || type === "text/html" || type === "application/xhtml+xml";
}

/**
 * The address to record as `finalUrl`: where the browser ended, without a user name, a password or a hash, and
 * only if it is another address than the one asked for. Nothing when it is not an http(s) address.
 */
export function finalUrlFor(requested: string, landed: string): string | undefined {
  const asked = parse(requested);
  const reached = parse(landed);
  if (asked === undefined || reached === undefined) return undefined;
  for (const url of [asked, reached]) {
    url.username = "";
    url.password = "";
    url.hash = "";
  }
  if (reached.href === asked.href) return undefined;
  const checked = httpUrlSchema.safeParse(reached.href);
  return checked.success ? checked.data : undefined;
}

/** What `checkArrival` needs of a browser page and of the answer to the navigation. */
export interface ArrivalPage {
  url(): string;
  evaluate(pageFunction: (codes: string) => number, codes?: string): Promise<number>;
}
export interface ArrivalResponse {
  status(): number;
  headers(): Record<string, string>;
}

/**
 * Looks at where a navigation ended and throws the typed error when the page cannot be analyzed as it is:
 * LOGIN_REQUIRED for a 401 or 403, and for a redirect to another path that is a login page (by its address, or
 * because it shows exactly one password field as its login: two is a sign-up or a change-password form, and one in a
 * form of a landing page that is about something else is a login inline, not a login page); INVALID_INPUT for an
 * answer that is not a web page. A 404 or a 500 is a page and is captured: it has its own problems. A login page
 * that was asked for directly is captured too. A prefix of language (`/` to `/en/`) is not another page when the page
 * declares that language.
 */
export async function checkArrival(
  page: ArrivalPage,
  response: ArrivalResponse | null,
  requestedUrl: string,
  guard: Guard,
): Promise<void> {
  if (response !== null) {
    const status = response.status();
    if (status === 401 || status === 403) throw loginRequired(requestedUrl, status);
    if (!isHtmlType(response.headers()["content-type"])) throw notAWebPage(requestedUrl);
  }
  const landed = page.url();
  if (!movedToOtherPath(requestedUrl, landed)) {
    // The addresses differ at most in a prefix that may be a language. It is one only if the language exists and the
    // page says it is in it (its `lang`, or a `hreflang`): with no such data, `/ai` is a page and the browser moved.
    const prefixes = differingLanguagePrefixes(requestedUrl, landed);
    if (prefixes.length === 0) return;
    if (
      prefixes.every(isKnownLanguage) &&
      (await guard(page.evaluate(countDeclaredLanguages, prefixes.join(" ")))) === prefixes.length
    ) {
      return;
    }
  }
  if (looksLikeLoginPath(landed) || (await guard(page.evaluate(countLoginPasswordFields))) === 1) {
    throw loginRequired(requestedUrl);
  }
}

/**
 * Throws LOGIN_REQUIRED for a login that shows up over the page while the address stays where it is: a window (a modal)
 * with exactly one password field, in front of a page that has something else to show. It is looked at once the page
 * has settled, and again after the pictures, because such a window can come at any time. A page that was asked for at a
 * login path is the page to analyze, as in `checkArrival`, and is not looked at.
 */
export async function checkLoginOverPage(
  page: ArrivalPage,
  requestedUrl: string,
  guard: Guard,
): Promise<void> {
  if (looksLikeLoginPath(requestedUrl)) return;
  if ((await guard(page.evaluate(countModalPasswordFields))) === 1) {
    throw loginRequired(requestedUrl);
  }
}
