import { describe, expect, it } from "vitest";
import {
  SESSION_LIMITS,
  hasSessionContent,
  parseSessionText,
  sessionForOrigin,
  sessionStateSchema,
  type SessionState,
} from "../src/session.js";

const SENTINEL = "FLAWDOT-COOKIE-SENTINEL-7f3a";
const cookie = (domain: string, name = "sid") => ({
  name,
  value: SENTINEL,
  domain,
  path: "/",
  expires: -1,
  httpOnly: true,
  secure: false,
  sameSite: "Lax" as const,
});
const state = (over: Partial<SessionState> = {}): SessionState => ({
  cookies: [cookie("app.example.com")],
  origins: [{ origin: "https://app.example.com", localStorage: [{ name: "k", value: "v" }] }],
  ...over,
});

describe("sessionStateSchema", () => {
  it("accepts what Playwright gives, with or without a partition key", () => {
    expect(sessionStateSchema.safeParse(state()).success).toBe(true);
    const partitioned = state({ cookies: [{ ...cookie("a.com"), partitionKey: "https://a.com" }] });
    expect(sessionStateSchema.safeParse(partitioned).success).toBe(true);
  });

  it("refuses a key that is not known, a wrong type and a wrong sameSite", () => {
    expect(sessionStateSchema.safeParse({ ...state(), extra: 1 }).success).toBe(false);
    const sameSite = state({ cookies: [{ ...cookie("a.com"), sameSite: "x" as never }] });
    expect(sessionStateSchema.safeParse(sameSite).success).toBe(false);
    const expires = state({ cookies: [{ ...cookie("a.com"), expires: "1" as never }] });
    expect(sessionStateSchema.safeParse(expires).success).toBe(false);
  });

  it("refuses too many cookies, a value that is too long and an origin that is not http", () => {
    const many = Array.from({ length: SESSION_LIMITS.cookies + 1 }, (_, n) =>
      cookie("a.com", `c${String(n)}`),
    );
    expect(sessionStateSchema.safeParse(state({ cookies: many })).success).toBe(false);
    const long = { ...cookie("a.com"), value: "x".repeat(SESSION_LIMITS.valueChars + 1) };
    expect(sessionStateSchema.safeParse(state({ cookies: [long] })).success).toBe(false);
    const file = state({ origins: [{ origin: "file:///etc", localStorage: [] }] });
    expect(sessionStateSchema.safeParse(file).success).toBe(false);
  });
});

describe("hasSessionContent", () => {
  it("is false for no cookie and no stored item, true for either", () => {
    expect(hasSessionContent({ cookies: [], origins: [] })).toBe(false);
    const empty = { cookies: [], origins: [{ origin: "https://a.com", localStorage: [] }] };
    expect(hasSessionContent(empty)).toBe(false);
    expect(hasSessionContent(state({ origins: [] }))).toBe(true);
    expect(hasSessionContent(state({ cookies: [] }))).toBe(true);
  });
});

describe("parseSessionText", () => {
  it("reads a valid text back", () => {
    expect(parseSessionText(JSON.stringify(state()))).toEqual(state());
  });

  it.each([
    ["not JSON", `{ "cookies": [ ${SENTINEL}`],
    ["a wrong shape", JSON.stringify({ cookies: [{ name: SENTINEL }], origins: [] })],
    ["a key that is not known", JSON.stringify({ ...state(), spare: SENTINEL })],
    [
      "a text that is too big",
      `{"cookies":[],"origins":[],"pad":"${"x".repeat(SESSION_LIMITS.totalChars)}"}`,
    ],
  ])("says one fixed thing for %s, with nothing of the text in it", (_name, text) => {
    let thrown: unknown;
    try {
      parseSessionText(text);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ code: "INVALID_INPUT" });
    expect(JSON.stringify(thrown)).not.toContain(SENTINEL);
    expect((thrown as Error).message).toBe(
      "The saved login of this site cannot be read: log in again.",
    );
  });

  it("refuses a login that is valid but too big as a file, whatever it holds", () => {
    const heavy = Array.from({ length: 150 }, (_, n) => ({
      ...cookie("a.com", `c${String(n)}`),
      value: "x".repeat(SESSION_LIMITS.valueChars - 1),
    }));

    expect(() => parseSessionText(JSON.stringify({ cookies: heavy, origins: [] }))).toThrow(
      /cannot be read/,
    );
  });

  it("checks the size before it parses: a text over the top is refused whatever it holds", () => {
    expect(() => parseSessionText(" ".repeat(SESSION_LIMITS.totalChars + 1))).toThrow(
      /cannot be read/,
    );
  });
});

describe("sessionForOrigin", () => {
  const site = "https://app.example.com";
  const domains = (s: SessionState) => s.cookies.map((c) => c.domain);

  it("keeps the cookies of the host alone, and those of a whole domain that it belongs to", () => {
    const all = state({
      cookies: [cookie("app.example.com"), cookie(".example.com"), cookie(".app.example.com")],
    });
    expect(domains(sessionForOrigin(all, site))).toEqual([
      "app.example.com",
      ".example.com",
      ".app.example.com",
    ]);
  });

  it("treats the host with and without www as one site, as the sites do", () => {
    const withWww = state({ cookies: [cookie("www.example.com")] });
    expect(sessionForOrigin(withWww, "https://example.com").cookies).toHaveLength(1);
    const without = state({ cookies: [cookie("example.com")] });
    expect(sessionForOrigin(without, "https://www.example.com").cookies).toHaveLength(1);
    const items = state({
      origins: [{ origin: "https://www.example.com", localStorage: [{ name: "a", value: "1" }] }],
    });
    expect(sessionForOrigin(items, "https://example.com").origins).toHaveLength(1);
  });

  it("drops the cookies of another site, a sibling, a child and a name that only ends the same way", () => {
    const all = state({
      cookies: [
        cookie("other.com"),
        cookie("evil-example.com"),
        cookie(".evil-example.com"),
        cookie("evilexample.com"),
        cookie("api.example.com"),
        cookie(".api.example.com"),
        cookie("example.com"), // a cookie of the parent host alone is not sent to a host under it
      ],
    });
    expect(sessionForOrigin(all, site).cookies).toEqual([]);
  });

  it("gives a numeric address no hosts under it", () => {
    const all = state({ cookies: [cookie(".1.5"), cookie("1.5"), cookie(".168.1.5")] });
    expect(sessionForOrigin(all, "http://192.168.1.5:8080").cookies).toEqual([]);
  });

  it("drops a domain that is only a top-level name, and keeps localhost for localhost", () => {
    const top = sessionForOrigin(state({ cookies: [cookie(".com")] }), "https://example.com");
    expect(top.cookies).toEqual([]);
    const local = sessionForOrigin(
      state({ cookies: [cookie("localhost")] }),
      "http://localhost:3000",
    );
    expect(local.cookies).toHaveLength(1);
  });

  it("keeps the cookies of 127.0.0.1 for that address and for no other", () => {
    const own = sessionForOrigin(state({ cookies: [cookie("127.0.0.1")] }), "http://127.0.0.1:9");
    expect(own.cookies).toHaveLength(1);
    const other = sessionForOrigin(state({ cookies: [cookie("127.0.0.1")] }), "http://127.0.0.2:9");
    expect(other.cookies).toEqual([]);
  });

  it("is not tied to the case of the domain of the cookie", () => {
    expect(
      sessionForOrigin(state({ cookies: [cookie("App.Example.COM")] }), site).cookies,
    ).toHaveLength(1);
  });

  it("keeps the stored items of the same origin only, port included", () => {
    const all = state({
      origins: [
        { origin: "https://app.example.com", localStorage: [{ name: "a", value: "1" }] },
        { origin: "https://app.example.com:8443", localStorage: [{ name: "b", value: "2" }] },
        { origin: "https://other.com", localStorage: [{ name: "c", value: "3" }] },
      ],
    });
    expect(sessionForOrigin(all, site).origins.map((o) => o.origin)).toEqual([
      "https://app.example.com",
    ]);
  });

  it("gives an empty login for an origin that cannot be read", () => {
    expect(sessionForOrigin(state(), "not a url")).toEqual({ cookies: [], origins: [] });
  });
});
