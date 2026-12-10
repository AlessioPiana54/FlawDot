import * as z from "zod";
import { httpUrlSchema } from "./domain.js";
import { FlawDotError, originOf } from "./errors.js";

// What a browser keeps of a login: the cookies and the localStorage of the site. It is a secret, so everything here is
// strict (a key that is not known is refused, a size has a top) and no message ever carries a name or a value of it.

/** The tops of a saved login. A real login is far under all of them; a file over one is not a login of ours. */
export const SESSION_LIMITS = {
  cookies: 300,
  origins: 20,
  localStorageItems: 200,
  nameChars: 256,
  valueChars: 32_768,
  /** The size of the whole file, checked before it is read as JSON. */
  totalChars: 512 * 1024,
} as const;

const cookieSchema = z.strictObject({
  name: z.string().min(1).max(SESSION_LIMITS.nameChars),
  value: z.string().max(SESSION_LIMITS.valueChars),
  domain: z.string().min(1).max(253),
  path: z.string().min(1).max(2048),
  /** Seconds since the epoch, or -1 for a cookie of the session of the browser. */
  expires: z.number(),
  httpOnly: z.boolean(),
  secure: z.boolean(),
  sameSite: z.enum(["Strict", "Lax", "None"]),
  /** Only a partitioned cookie has one. */
  partitionKey: z.string().max(2048).optional(),
});

const originEntrySchema = z.strictObject({
  origin: httpUrlSchema,
  localStorage: z
    .array(
      z.strictObject({
        name: z.string().max(SESSION_LIMITS.nameChars),
        value: z.string().max(SESSION_LIMITS.valueChars),
      }),
    )
    .max(SESSION_LIMITS.localStorageItems),
});

/** The `storageState` of Playwright, as a browser gives it and takes it back. */
export const sessionStateSchema = z.strictObject({
  cookies: z.array(cookieSchema).max(SESSION_LIMITS.cookies),
  origins: z.array(originEntrySchema).max(SESSION_LIMITS.origins),
});
export type SessionState = z.infer<typeof sessionStateSchema>;

/** Whether there is anything to save: a login that left no cookie and no stored item is no login. */
export function hasSessionContent(state: SessionState): boolean {
  return state.cookies.length > 0 || state.origins.some((entry) => entry.localStorage.length > 0);
}

/**
 * Reads a saved login from its text. The text is checked for size before it is parsed, and every failure says the same
 * fixed thing: the message of a parser or of a schema may quote a piece of what it read, and this is a secret.
 */
export function parseSessionText(text: string): SessionState {
  const unreadable = (): FlawDotError =>
    new FlawDotError("INVALID_INPUT", "The saved login of this site cannot be read: log in again.");
  if (text.length > SESSION_LIMITS.totalChars) throw unreadable();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw unreadable();
  }
  const result = sessionStateSchema.safeParse(parsed);
  if (!result.success) throw unreadable();
  return result.data;
}

/** "www.example.com" and "example.com" are one site for a login: the site often sends the visitor from one to the other. */
const bare = (host: string): string => (host.startsWith("www.") ? host.slice(4) : host);
const isAddress = (host: string): boolean =>
  /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");

/**
 * Whether a cookie of `domain` is sent to `host`. A browser writes a cookie of one host alone with no leading dot, and a
 * cookie of a whole domain with one: the first reaches that host only, the second the host and every host under it. A
 * numeric address has no hosts under it, and a name with no dot (a top-level name) is no domain to share.
 */
function cookieReaches(host: string, rawDomain: string): boolean {
  const lower = rawDomain.toLowerCase();
  if (!lower.startsWith(".")) return bare(lower) === bare(host);
  const domain = lower.slice(1);
  if (bare(domain) === bare(host)) return true;
  return !isAddress(host) && domain.includes(".") && host.endsWith(`.${domain}`);
}

const sameSite = (a: string, b: string): boolean =>
  a.replace("://www.", "://") === b.replace("://www.", "://");

/**
 * Keeps of a login only what belongs to one site: the cookies that its host receives (its own, or those of a parent
 * domain such as ".example.com", which a login needs) and the stored items of its own origin. A cookie has no port, so
 * the port of the origin does not count for the cookies, and counts for the items. Used to save, and again to use, so a
 * file that was changed by hand cannot take another site's cookies into a page.
 */
export function sessionForOrigin(state: SessionState, origin: string): SessionState {
  const site = originOf(origin); // scheme, host and port, with the host in lower case and a default port left out
  const host = /^https?:\/\/(\[[^\]]+\]|[^/:?#]+)(?::\d+)?$/.exec(site)?.[1];
  if (host === undefined) return { cookies: [], origins: [] };
  return {
    cookies: state.cookies.filter((cookie) => cookieReaches(host, cookie.domain)),
    origins: state.origins.filter((entry) => sameSite(originOf(entry.origin), site)),
  };
}
