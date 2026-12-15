import { describe, expect, it } from "vitest";
import { getSameOrigin, type HttpClient, type HttpResponse } from "../src/http.js";
import { never } from "./support/errors.js";

const ORIGIN = "https://example.com";

const reply = (overrides: Partial<HttpResponse> = {}): HttpResponse => ({
  status: 200,
  url: "",
  contentType: "text/html",
  body: "<p>ok</p>",
  location: null,
  truncated: false,
  ...overrides,
});

/** A client that answers each address as the script says, and writes down what it was asked. */
function scripted(script: Record<string, Partial<HttpResponse>>) {
  const asked: string[] = [];
  const http: HttpClient = {
    get: (url) => {
      asked.push(url);
      return Promise.resolve(reply({ ...script[url], url }));
    },
  };
  return { http, asked };
}

const redirect = (location: string, status = 302): Partial<HttpResponse> => ({
  status,
  body: "",
  location,
});

describe("getSameOrigin", () => {
  it("does not ask for the first address either when it is not on the origin", async () => {
    const { http, asked } = scripted({});
    expect(await getSameOrigin(http, "https://other.test/a", ORIGIN, never)).toEqual({
      kind: "offsite",
      origin: "https://other.test",
    });
    expect(await getSameOrigin(http, `https://user:pw@example.com/a`, ORIGIN, never)).toEqual({
      kind: "offsite",
      origin: null,
    });
    expect(await getSameOrigin(http, "not an address", ORIGIN, never)).toEqual({
      kind: "offsite",
      origin: null,
    });
    expect(asked).toEqual([]);
  });

  it("gives the answer when there is no redirect", async () => {
    const { http, asked } = scripted({});
    const result = await getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never);
    expect(result).toMatchObject({ kind: "ok", finalUrl: `${ORIGIN}/a` });
    expect(asked).toEqual([`${ORIGIN}/a`]);
  });

  it("follows a redirect that stays on the origin, with a relative or an absolute address", async () => {
    const { http, asked } = scripted({
      [`${ORIGIN}/a`]: redirect("/b", 301),
      [`${ORIGIN}/b`]: redirect(`${ORIGIN}/c`, 307),
    });
    const result = await getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never);
    expect(result).toMatchObject({ kind: "ok", finalUrl: `${ORIGIN}/c` });
    expect(asked).toEqual([`${ORIGIN}/a`, `${ORIGIN}/b`, `${ORIGIN}/c`]);
  });

  it("follows the address as the server wrote it: /a to /a/ is not turned back into /a", async () => {
    const { http, asked } = scripted({ [`${ORIGIN}/a`]: redirect("/a/") });
    const result = await getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never);
    expect(result).toMatchObject({ kind: "ok", finalUrl: `${ORIGIN}/a/` });
    expect(asked).toEqual([`${ORIGIN}/a`, `${ORIGIN}/a/`]);
  });

  describe("does not follow, and does not ask, an address that is not on the origin", () => {
    it.each([
      ["another host", "https://other.test/x", "https://other.test"],
      ["www", "https://www.example.com/x", "https://www.example.com"],
      ["http for https", "http://example.com/x", "http://example.com"],
      ["another port", "https://example.com:8443/x", "https://example.com:8443"],
      ["a scheme-relative address", "//evil.test/x", "https://evil.test"],
      ["a lookalike host", "https://example.com.evil.test/x", "https://example.com.evil.test"],
    ])("%s", async (_what, location, origin) => {
      const { http, asked } = scripted({ [`${ORIGIN}/a`]: redirect(location) });
      const result = await getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never);
      expect(result).toEqual({ kind: "offsite", origin });
      expect(asked).toEqual([`${ORIGIN}/a`]);
    });

    it.each([
      ["a user and a password", "https://user:pw@example.com/x"],
      ["javascript", "javascript:alert(1)"],
      ["a file", "file:///etc/passwd"],
      ["an address that is not one", "http://"],
    ])("%s: it leaves, and it has no origin to say", async (_what, location) => {
      const { http, asked } = scripted({ [`${ORIGIN}/a`]: redirect(location) });
      const result = await getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never);
      expect(result).toEqual({ kind: "offsite", origin: null });
      expect(asked).toEqual([`${ORIGIN}/a`]);
    });

    it("also in the second hop", async () => {
      const { http, asked } = scripted({
        [`${ORIGIN}/a`]: redirect("/b"),
        [`${ORIGIN}/b`]: redirect("https://other.test/c"),
      });
      expect(await getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never)).toEqual({
        kind: "offsite",
        origin: "https://other.test",
      });
      expect(asked).toEqual([`${ORIGIN}/a`, `${ORIGIN}/b`]);
    });
  });

  it("gives a redirect that has nowhere to go as an answer", async () => {
    const { http } = scripted({ [`${ORIGIN}/a`]: { status: 304, body: "", location: null } });
    const result = await getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never);
    expect(result).toMatchObject({ kind: "ok", response: { status: 304 } });
  });

  it("stops after the hops allowed, and says that the address does not settle", async () => {
    const script: Record<string, Partial<HttpResponse>> = {};
    for (let n = 0; n < 10; n += 1)
      script[`${ORIGIN}/${String(n)}`] = redirect(`/${String(n + 1)}`);
    const { http, asked } = scripted(script);
    await expect(getSameOrigin(http, `${ORIGIN}/0`, ORIGIN, never, 5)).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    expect(asked).toHaveLength(6); // the first request and 5 hops
  });

  it("stops a loop", async () => {
    const { http } = scripted({
      [`${ORIGIN}/a`]: redirect("/b"),
      [`${ORIGIN}/b`]: redirect("/a"),
    });
    await expect(getSameOrigin(http, `${ORIGIN}/a`, ORIGIN, never)).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
  });

  it("does not put the path or the query of the address in the message", async () => {
    const { http } = scripted({ [`${ORIGIN}/a?token=SECRET`]: redirect("/a?token=SECRET") });
    const error = await getSameOrigin(http, `${ORIGIN}/a?token=SECRET`, ORIGIN, never).then(
      () => null,
      (caught: unknown) => caught as Error,
    );
    expect(error?.message).not.toContain("SECRET");
    expect(error?.message).not.toContain("/a");
  });
});
