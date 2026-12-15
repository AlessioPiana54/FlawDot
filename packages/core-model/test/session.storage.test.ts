import { describe, expect, it } from "vitest";
import {
  SESSION_LIMITS,
  hasSessionContent,
  parseSessionText,
  sessionForOrigin,
  sessionStateSchema,
  type SessionState,
} from "../src/session.js";

// The parts of a login that came with the Task 29b: the session storage and the IndexedDB of a site, and the public
// suffixes that a cookie of a whole domain must never be shared at.

const SENTINEL = "FLAWDOT-SESSION-SENTINEL-91c2";
const cookie = (domain: string) => ({
  name: "sid",
  value: SENTINEL,
  domain,
  path: "/",
  expires: -1,
  httpOnly: true,
  secure: true,
  sameSite: "Lax" as const,
});
const record = (value: unknown, key?: unknown) => (key === undefined ? { value } : { key, value });
const database = (records: object[] = [record({ token: SENTINEL })]) => ({
  name: "auth",
  version: 1,
  stores: [
    {
      name: "tokens",
      autoIncrement: false,
      keyPath: "id",
      records,
      indexes: [{ name: "by-user", keyPath: "user", multiEntry: false, unique: true }],
    },
  ],
});
const origin = (over: object = {}) => ({
  origin: "https://app.example.com",
  localStorage: [],
  ...over,
});
const login = (entry: object): SessionState =>
  ({
    cookies: [],
    origins: [origin(entry)],
  }) as SessionState;

describe("a login with session storage and IndexedDB", () => {
  it("is read when the origin has them, and still when it has neither (a file of before)", () => {
    const full = login({
      sessionStorage: [{ name: "token", value: SENTINEL }],
      indexedDB: [database()],
    });
    expect(sessionStateSchema.safeParse(full).success).toBe(true);
    expect(sessionStateSchema.safeParse(login({})).success).toBe(true);
  });

  it("keeps what a record holds, a key that is not a string and an encoded value included", () => {
    const encoded = {
      keyEncoded: { ta: { b: "AAEC", k: "ui8" } },
      valueEncoded: { d: "2026-12-15T00:00:00.000Z" },
    };
    const parsed = sessionStateSchema.parse(
      login({ indexedDB: [database([record({ a: [1, null, "x"] }, 7), encoded])] }),
    );
    expect(parsed.origins[0]?.indexedDB?.[0]?.stores[0]?.records).toEqual([
      record({ a: [1, null, "x"] }, 7),
      encoded,
    ]);
  });

  it("refuses a key that is not known, anywhere in them", () => {
    const bad = (value: object) => sessionStateSchema.safeParse(login(value)).success;
    expect(bad({ sessionStorage: [{ name: "a", value: "b", extra: 1 }] })).toBe(false);
    expect(bad({ indexedDB: [{ ...database(), extra: 1 }] })).toBe(false);
    const db = database();
    expect(bad({ indexedDB: [{ ...db, stores: [{ ...db.stores[0], extra: 1 }] }] })).toBe(false);
    expect(bad({ indexedDB: [database([{ value: 1, extra: 1 }])] })).toBe(false);
    const index = { name: "i", multiEntry: false, unique: false, extra: 1 };
    expect(bad({ indexedDB: [{ ...db, stores: [{ ...db.stores[0], indexes: [index] }] }] })).toBe(
      false,
    );
  });

  it("refuses a wrong type", () => {
    const db = database();
    const bad = (value: object) => sessionStateSchema.safeParse(login(value)).success;
    expect(bad({ sessionStorage: [{ name: "a", value: 1 }] })).toBe(false);
    expect(bad({ indexedDB: [{ ...db, version: "1" }] })).toBe(false);
    expect(
      bad({ indexedDB: [{ ...db, stores: [{ ...db.stores[0], autoIncrement: "no" }] }] }),
    ).toBe(false);
    expect(bad({ indexedDB: [{ ...db, name: "" }] })).toBe(false);
  });

  it("has a top for every list and every text", () => {
    const bad = (value: object) => sessionStateSchema.safeParse(login(value)).success;
    const items = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ name: `k${String(i)}`, value: "v" }));
    expect(bad({ sessionStorage: items(SESSION_LIMITS.sessionStorageItems) })).toBe(true);
    expect(bad({ sessionStorage: items(SESSION_LIMITS.sessionStorageItems + 1) })).toBe(false);
    const long = "x".repeat(SESSION_LIMITS.valueChars + 1);
    expect(bad({ sessionStorage: [{ name: "a", value: long }] })).toBe(false);
    expect(
      bad({ sessionStorage: [{ name: "x".repeat(SESSION_LIMITS.nameChars + 1), value: "" }] }),
    ).toBe(false);

    const dbs = (n: number) => Array.from({ length: n }, () => database());
    expect(bad({ indexedDB: dbs(SESSION_LIMITS.databases) })).toBe(true);
    expect(bad({ indexedDB: dbs(SESSION_LIMITS.databases + 1) })).toBe(false);

    const db = database();
    const stores = (n: number) => Array.from({ length: n }, () => db.stores[0]);
    expect(bad({ indexedDB: [{ ...db, stores: stores(SESSION_LIMITS.stores) }] })).toBe(true);
    expect(bad({ indexedDB: [{ ...db, stores: stores(SESSION_LIMITS.stores + 1) }] })).toBe(false);

    const records = (n: number) => Array.from({ length: n }, () => record(1));
    expect(bad({ indexedDB: [database(records(SESSION_LIMITS.records))] })).toBe(true);
    expect(bad({ indexedDB: [database(records(SESSION_LIMITS.records + 1))] })).toBe(false);

    const indexes = (n: number) =>
      Array.from({ length: n }, () => ({ name: "i", multiEntry: false, unique: false }));
    const withIndexes = (n: number) => ({
      ...db,
      stores: [{ ...db.stores[0], indexes: indexes(n) }],
    });
    expect(bad({ indexedDB: [withIndexes(SESSION_LIMITS.indexes)] })).toBe(true);
    expect(bad({ indexedDB: [withIndexes(SESSION_LIMITS.indexes + 1)] })).toBe(false);
  });

  it("refuses a record that is nested too deep, without a stack overflow", () => {
    let deep: unknown = 1;
    for (let depth = 0; depth < 100_000; depth += 1) deep = [deep];
    const result = sessionStateSchema.safeParse(login({ indexedDB: [database([record(deep)])] }));
    expect(result.success).toBe(false);
    const nested = (levels: number): unknown => {
      let value: unknown = 1;
      for (let depth = 0; depth < levels; depth += 1) value = [value];
      return value;
    };
    const within = (levels: number): boolean =>
      sessionStateSchema.safeParse(login({ indexedDB: [database([record(nested(levels))])] }))
        .success;
    expect(within(SESSION_LIMITS.recordDepth)).toBe(true);
    expect(within(SESSION_LIMITS.recordDepth + 1)).toBe(false);
  });

  it("refuses a value that is not JSON", () => {
    const result = sessionStateSchema.safeParse(
      login({ indexedDB: [database([record(() => 1)])] }),
    );
    expect(result.success).toBe(false);
  });
});

describe("hasSessionContent with the new parts", () => {
  it("counts a session storage item or an IndexedDB record as content", () => {
    expect(hasSessionContent(login({ sessionStorage: [{ name: "a", value: "b" }] }))).toBe(true);
    expect(hasSessionContent(login({ indexedDB: [database()] }))).toBe(true);
  });

  it("counts nothing for empty lists, a database with no store or a store with no record", () => {
    expect(hasSessionContent(login({ sessionStorage: [], indexedDB: [] }))).toBe(false);
    expect(hasSessionContent(login({ indexedDB: [{ ...database(), stores: [] }] }))).toBe(false);
    expect(hasSessionContent(login({ indexedDB: [database([])] }))).toBe(false);
  });
});

describe("parseSessionText with the new parts", () => {
  it("reads a login that has them", () => {
    const text = JSON.stringify(login({ sessionStorage: [{ name: "t", value: "1" }] }));
    expect(parseSessionText(text).origins[0]?.sessionStorage).toEqual([{ name: "t", value: "1" }]);
  });

  it("takes a file of 4 MB, and no more", () => {
    expect(SESSION_LIMITS.totalChars).toBe(4 * 1024 * 1024);
    const pad = (n: number) => `{"cookies":[],"origins":[]${" ".repeat(n)}}`;
    expect(parseSessionText(pad(SESSION_LIMITS.totalChars - 30))).toEqual({
      cookies: [],
      origins: [],
    });
    expect(() => parseSessionText(pad(SESSION_LIMITS.totalChars))).toThrow(
      "The saved login of this site cannot be read: log in again.",
    );
  });

  it("says the same fixed thing for a text nested far too deep", () => {
    const text = `{"cookies":[],"origins":[{"origin":"https://a.com","localStorage":[],"indexedDB":[{"name":"d","version":1,"stores":[{"name":"s","autoIncrement":false,"records":[{"value":${"[".repeat(
      200_000,
    )}1${"]".repeat(200_000)}}],"indexes":[]}]}]}]}`;
    expect(text.length).toBeLessThan(SESSION_LIMITS.totalChars);
    let thrown: unknown;
    try {
      parseSessionText(text);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: "INVALID_INPUT",
      message: "The saved login of this site cannot be read: log in again.",
    });
  });
});

describe("sessionForOrigin with the new parts", () => {
  it("keeps the session storage and the IndexedDB of the origin it keeps, and drops those of others", () => {
    const own = {
      origin: "https://app.example.com",
      localStorage: [],
      sessionStorage: [{ name: "t", value: "1" }],
      indexedDB: [database()],
    };
    const other = { ...own, origin: "https://other.com" };
    const all: SessionState = { cookies: [], origins: [own, other] } as SessionState;
    expect(sessionForOrigin(all, "https://app.example.com").origins).toEqual([own]);
  });
});

describe("a cookie of a whole domain and the public suffixes", () => {
  const reaches = (domain: string, site: string): boolean =>
    sessionForOrigin({ cookies: [cookie(domain)], origins: [] }, site).cookies.length === 1;

  it("is never given to a site when the domain is a public suffix", () => {
    expect(reaches(".co.uk", "https://shop.example.co.uk")).toBe(false);
    expect(reaches(".com.au", "https://shop.example.com.au")).toBe(false);
    expect(reaches(".com", "https://example.com")).toBe(false);
    expect(reaches(".uk", "https://example.co.uk")).toBe(false);
  });

  it("is never given when the suffix is one that anyone can register under", () => {
    expect(reaches(".github.io", "https://alice.github.io")).toBe(false);
    expect(reaches(".blogspot.com", "https://alice.blogspot.com")).toBe(false);
    expect(reaches(".vercel.app", "https://alice.vercel.app")).toBe(false);
  });

  it("is given when the domain is a site under a suffix, to that site and the ones under it", () => {
    expect(reaches(".example.co.uk", "https://shop.example.co.uk")).toBe(true);
    expect(reaches(".example.co.uk", "https://example.co.uk")).toBe(true);
    expect(reaches(".alice.github.io", "https://alice.github.io")).toBe(true);
    expect(reaches(".example.com", "https://app.example.com")).toBe(true);
  });

  it("is not given to a site that is outside the domain", () => {
    expect(reaches(".example.co.uk", "https://other.co.uk")).toBe(false);
    expect(reaches(".example.co.uk", "https://notexample.co.uk")).toBe(false);
  });

  it("keeps the rules of before for a cookie of one host, an address and a name with no dot", () => {
    expect(reaches("shop.example.co.uk", "https://shop.example.co.uk")).toBe(true);
    expect(reaches("127.0.0.1", "http://127.0.0.1:3000")).toBe(true);
    expect(reaches(".127.0.0.1", "http://127.0.0.1:3000")).toBe(true);
    expect(reaches("localhost", "http://localhost:3000")).toBe(true);
    expect(reaches(".localhost", "http://localhost:3000")).toBe(true);
    expect(reaches(".example.com", "http://127.0.0.1:3000")).toBe(false);
  });

  it("is not given to a site that is itself a public suffix, even when the host is the domain", () => {
    expect(reaches(".github.io", "https://github.io")).toBe(false);
    expect(reaches(".co.uk", "https://co.uk")).toBe(false);
  });
});
