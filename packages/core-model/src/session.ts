import { getPublicSuffix } from "tldts";
import * as z from "zod";
import { httpUrlSchema } from "./domain.js";
import { FlawDotError, originOf } from "./errors.js";

// What a browser keeps of a login: the cookies, and the local storage, the session storage and the IndexedDB of the
// site. It is a secret, so everything here is strict (a key that is not known is refused, a size has a top) and no
// message ever carries a name or a value of it.

/** The tops of a saved login. A real login is far under all of them; a file over one is not a login of ours. */
export const SESSION_LIMITS = {
  cookies: 300,
  origins: 20,
  localStorageItems: 200,
  sessionStorageItems: 200,
  /** IndexedDB, per origin: the databases, the stores of a database, the records and the indexes of a store. */
  databases: 20,
  stores: 50,
  records: 5000,
  indexes: 50,
  /** How deep the value of a record may nest: a real one is a few levels, and a parser must not run out of stack. */
  recordDepth: 64,
  nameChars: 256,
  valueChars: 32_768,
  /** The size of the whole file, checked before it is read as JSON. */
  totalChars: 4 * 1024 * 1024,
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

const storedItemsSchema = (max: number) =>
  z
    .array(
      z.strictObject({
        name: z.string().max(SESSION_LIMITS.nameChars),
        value: z.string().max(SESSION_LIMITS.valueChars),
      }),
    )
    .max(max);

/** Whether a value nests no deeper than `max`. Not recursive: the value may come from a file written by anyone. */
function nestsWithin(value: unknown, max: number): boolean {
  const pending: Array<[unknown, number]> = [[value, 0]];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const [item, depth] = next;
    if (typeof item !== "object" || item === null) continue;
    if (depth >= max) return false;
    for (const child of Object.values(item)) pending.push([child, depth + 1]);
  }
  return true;
}

/** A value that IndexedDB holds, as Playwright writes it: JSON, or the JSON it uses for what JSON cannot say. */
const recordValueSchema = z
  .unknown()
  .refine((value) => nestsWithin(value, SESSION_LIMITS.recordDepth))
  .pipe(z.json());

const pathSchema = z.string().max(SESSION_LIMITS.nameChars);

const indexedDbSchema = z.strictObject({
  name: z.string().min(1).max(SESSION_LIMITS.nameChars),
  version: z.number().int().min(1),
  stores: z
    .array(
      z.strictObject({
        name: z.string().max(SESSION_LIMITS.nameChars),
        autoIncrement: z.boolean(),
        keyPath: pathSchema.optional(),
        keyPathArray: z.array(pathSchema).optional(),
        records: z
          .array(
            z.strictObject({
              key: recordValueSchema.optional(),
              keyEncoded: recordValueSchema.optional(),
              value: recordValueSchema.optional(),
              valueEncoded: recordValueSchema.optional(),
            }),
          )
          .max(SESSION_LIMITS.records),
        indexes: z
          .array(
            z.strictObject({
              name: z.string().max(SESSION_LIMITS.nameChars),
              keyPath: pathSchema.optional(),
              keyPathArray: z.array(pathSchema).optional(),
              multiEntry: z.boolean(),
              unique: z.boolean(),
            }),
          )
          .max(SESSION_LIMITS.indexes),
      }),
    )
    .max(SESSION_LIMITS.stores),
});

// `sessionStorage` and `indexedDB` are not in the file of a login that was saved before they were kept: they are optional.
const originEntrySchema = z.strictObject({
  origin: httpUrlSchema,
  localStorage: storedItemsSchema(SESSION_LIMITS.localStorageItems),
  /** Not in the `storageState` of Playwright: the login window reads it from the pages, and a capture puts it back. */
  sessionStorage: storedItemsSchema(SESSION_LIMITS.sessionStorageItems).optional(),
  indexedDB: z.array(indexedDbSchema).max(SESSION_LIMITS.databases).optional(),
});
export type OriginEntry = z.infer<typeof originEntrySchema>;

/** The `storageState` of Playwright, as a browser gives it and takes it back. */
export const sessionStateSchema = z.strictObject({
  cookies: z.array(cookieSchema).max(SESSION_LIMITS.cookies),
  origins: z.array(originEntrySchema).max(SESSION_LIMITS.origins),
});
export type SessionState = z.infer<typeof sessionStateSchema>;

/** Whether there is anything to save: a login that left no cookie, no stored item and no record is no login. */
export function hasSessionContent(state: SessionState): boolean {
  return (
    state.cookies.length > 0 ||
    state.origins.some(
      (entry) =>
        entry.localStorage.length > 0 ||
        (entry.sessionStorage?.length ?? 0) > 0 ||
        (entry.indexedDB ?? []).some((db) => db.stores.some((store) => store.records.length > 0)),
    )
  );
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
  // A schema that runs out of stack throws instead of failing: that, too, is a text that is not a login.
  let result: ReturnType<typeof sessionStateSchema.safeParse>;
  try {
    result = sessionStateSchema.safeParse(parsed);
  } catch {
    throw unreadable();
  }
  if (!result.success) throw unreadable();
  return result.data;
}

/** "www.example.com" and "example.com" are one site for a login: the site often sends the visitor from one to the other. */
const bare = (host: string): string => (host.startsWith("www.") ? host.slice(4) : host);
const isAddress = (host: string): boolean =>
  /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");

/**
 * Whether `domain` is a public suffix: a name under which anyone can register their own (`co.uk`, and also `github.io`,
 * which is in the private part of the list). A cookie of such a domain would reach every site under it.
 */
const isPublicSuffix = (domain: string): boolean =>
  getPublicSuffix(domain, { allowPrivateDomains: true }) === domain;

/**
 * Whether a cookie of `domain` is sent to `host`. A browser writes a cookie of one host alone with no leading dot, and a
 * cookie of a whole domain with one: the first reaches that host only, the second the host and every host under it. A
 * numeric address has no hosts under it, a name with no dot (a top-level name) is no domain to share, and neither is a
 * public suffix such as `co.uk`: a file changed by hand must not give the cookies of "every `.co.uk`" to one site.
 */
function cookieReaches(host: string, rawDomain: string): boolean {
  const lower = rawDomain.toLowerCase();
  if (!lower.startsWith(".")) return bare(lower) === bare(host);
  const domain = lower.slice(1);
  const shared = domain.includes(".") && !isPublicSuffix(domain);
  // The host is the domain itself: that is the cookie of the site, unless the domain is one that is not a site.
  if (bare(domain) === bare(host)) return shared || !domain.includes(".");
  return !isAddress(host) && shared && host.endsWith(`.${domain}`);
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
