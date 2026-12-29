import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_BODY_BYTES } from "../src/index.js";
import { makeHarness, ORIGIN, PORT, TOKEN, type Harness } from "./support/app.js";

let h: Harness;
beforeEach(async () => {
  h = await makeHarness();
});
afterEach(async () => {
  await h.cleanup();
});

const hostOf = (host: string) => ({ host });
const cookieOf = (token: string) => ({ cookie: `flawdot_session=${token}` });
const bodyOf = async (response: Response) => (await response.json()) as Record<string, unknown>;

describe("the name of the server (DNS rebinding)", () => {
  it.each([
    "evil.example",
    `evil.example:${String(PORT)}`,
    "127.0.0.1",
    "127.0.0.1:1",
    "[::1]:4400",
    "",
  ])("answers 421 to the Host %j", async (host) => {
    const response = await h.ask("/api/ping", { headers: hostOf(host) });
    expect(response.status).toBe(421);
    expect(await bodyOf(response)).toMatchObject({ error: { code: "INVALID_INPUT" } });
  });

  it.each([`127.0.0.1:${String(PORT)}`, `localhost:${String(PORT)}`, `LOCALHOST:${String(PORT)}`])(
    "answers to the Host %j",
    async (host) => {
      expect((await h.ask("/api/ping", { headers: hostOf(host) })).status).toBe(200);
    },
  );

  it("answers 421, and not an error of the server, to a request with no Host at all", async () => {
    const response = await h.app.request(`${ORIGIN}/api/ping`, {
      headers: { cookie: `flawdot_session=${TOKEN}` },
    });
    expect(response.status).toBe(421);
  });

  it("asks for the Host before anything else, so a wrong name never learns whether the token is right", async () => {
    const response = await h.ask(`/?t=${TOKEN}`, { headers: hostOf("evil.example") });
    expect(response.status).toBe(421);
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});

describe("the token and the cookie (a page of another site)", () => {
  it("refuses an API request without the cookie", async () => {
    const response = await h.app.request(`${ORIGIN}/api/ping`, {
      headers: hostOf(`127.0.0.1:${String(PORT)}`),
    });
    expect(response.status).toBe(401);
  });

  it("refuses the interface itself without the cookie", async () => {
    const response = await h.app.request(`${ORIGIN}/`, {
      headers: hostOf(`127.0.0.1:${String(PORT)}`),
    });
    expect(response.status).toBe(401);
  });

  it.each(["", "wrong", `${TOKEN}x`, TOKEN.slice(1), "a".repeat(5000)])(
    "refuses a cookie that is %j",
    async (value) => {
      const response = await h.ask("/api/ping", { headers: cookieOf(value) });
      expect(response.status).toBe(401);
    },
  );

  it("exchanges the token of the link for a cookie, and sends the browser on without the token", async () => {
    const response = await h.app.request(`${ORIGIN}/?t=${TOKEN}&page=2`, {
      headers: hostOf(`127.0.0.1:${String(PORT)}`),
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/?page=2");
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`flawdot_session=${TOKEN}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toMatch(/Domain=/i);
    expect(cookie).not.toMatch(/Max-Age|Expires/i);
  });

  it.each(["//evil.example/x", "/\\evil.example", "///evil.example"])(
    "sends the browser on to a path of this site, never to another, for %s",
    async (path) => {
      const response = await h.app.request(`${ORIGIN}${path}?t=${TOKEN}`, {
        headers: hostOf(`127.0.0.1:${String(PORT)}`),
      });
      const location = response.headers.get("location") ?? "";
      expect(response.status).toBe(303);
      expect(location.startsWith("/")).toBe(true);
      expect(location.startsWith("//")).toBe(false);
      expect(location).not.toContain("\\");
    },
  );

  it("refuses a link with a wrong token and gives no cookie", async () => {
    const response = await h.app.request(`${ORIGIN}/?t=wrong`, {
      headers: hostOf(`127.0.0.1:${String(PORT)}`),
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("does not take the token from the address of a request that changes something", async () => {
    const response = await h.app.request(`${ORIGIN}/api/echo?t=${TOKEN}`, {
      method: "POST",
      headers: { ...hostOf(`127.0.0.1:${String(PORT)}`), origin: ORIGIN },
      body: "x",
    });
    expect(response.status).toBe(401);
  });

  it("does not put the token in a body, a header or a log", async () => {
    const response = await h.ask("/api/unexpected");
    expect(JSON.stringify(await response.json())).not.toContain(TOKEN);
    expect(h.logs.join("\n")).not.toContain(TOKEN);
    expect([...response.headers.values()].join("\n")).not.toContain(TOKEN);
  });
});

describe("where a request comes from (CSRF)", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "refuses a %s from another origin",
    async (method) => {
      const response = await h.ask("/api/change", {
        method,
        headers: { origin: "https://evil.example" },
      });
      expect(response.status).toBe(403);
    },
  );

  it("refuses a request that changes something and has no Origin, which is not a page", async () => {
    const headers = new Headers({
      cookie: `flawdot_session=${TOKEN}`,
      host: `127.0.0.1:${String(PORT)}`,
    });
    const response = await h.app.request(`${ORIGIN}/api/change`, { method: "PUT", headers });
    expect(response.status).toBe(403);
  });

  it.each([
    "null",
    `http://127.0.0.1:${String(PORT + 1)}`,
    `https://127.0.0.1:${String(PORT)}`,
    `${ORIGIN}.evil.example`,
  ])("refuses the Origin %j", async (origin) => {
    const response = await h.ask("/api/change", { method: "PUT", headers: { origin } });
    expect(response.status).toBe(403);
  });

  it.each([ORIGIN, `http://localhost:${String(PORT)}`])(
    "accepts the Origin %j on a change",
    async (origin) => {
      const response = await h.ask("/api/change", { method: "PUT", headers: { origin } });
      expect(response.status).toBe(200);
    },
  );

  it("refuses what the browser says is cross-site, whatever the Origin says", async () => {
    const response = await h.ask("/api/ping", { headers: { "sec-fetch-site": "cross-site" } });
    expect(response.status).toBe(403);
    const same = await h.ask("/api/change", {
      method: "PUT",
      headers: { "sec-fetch-site": "same-site", origin: ORIGIN },
    });
    expect(same.status).toBe(403);
    expect(
      (await h.ask("/api/ping", { headers: { "sec-fetch-site": "same-origin" } })).status,
    ).toBe(200);
  });

  it("accepts what the browser says does not come from a page (a link that was typed or opened by the system)", async () => {
    expect((await h.ask("/api/ping", { headers: { "sec-fetch-site": "none" } })).status).toBe(200);
  });

  it("does not need an Origin for a read", async () => {
    expect((await h.ask("/api/ping")).status).toBe(200);
  });
});

describe("no CORS", () => {
  it.each([
    ["a read", () => h.ask("/api/ping", { headers: { origin: "https://evil.example" } })],
    [
      "a refused change",
      () => h.ask("/api/change", { method: "PUT", headers: { origin: "https://evil.example" } }),
    ],
    [
      "a preflight",
      () =>
        h.ask("/api/change", {
          method: "OPTIONS",
          headers: { origin: "https://evil.example", "access-control-request-method": "PUT" },
        }),
    ],
    ["a refused host", () => h.ask("/api/ping", { headers: hostOf("evil.example") })],
  ])("has no Access-Control header on %s", async (_name, call) => {
    const response = await call();
    expect(
      [...response.headers.keys()].filter((name) => name.startsWith("access-control-")),
    ).toEqual([]);
  });

  it("does not answer a preflight with a permission", async () => {
    const response = await h.ask("/api/change", {
      method: "OPTIONS",
      headers: { origin: "https://evil.example", "access-control-request-method": "PUT" },
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});

describe("the headers of every answer", () => {
  const needed = [
    ["x-content-type-options", "nosniff"],
    ["x-frame-options", "DENY"],
    ["referrer-policy", "no-referrer"],
    ["cross-origin-resource-policy", "same-origin"],
    ["cache-control", "no-store"],
  ] as const;

  it.each([
    ["a good answer", () => h.ask("/api/ping")],
    ["the interface", () => h.ask("/")],
    ["an asset", () => h.ask("/assets/app.js")],
    [
      "a 401",
      () => h.app.request(`${ORIGIN}/api/ping`, { headers: hostOf(`127.0.0.1:${String(PORT)}`) }),
    ],
    ["a 421", () => h.ask("/api/ping", { headers: hostOf("evil.example") })],
    [
      "a 403",
      () => h.ask("/api/change", { method: "PUT", headers: { origin: "https://evil.example" } }),
    ],
    ["a 404", () => h.ask("/api/nowhere")],
    ["an error of the server", () => h.ask("/api/unexpected")],
    [
      "a redirect",
      () =>
        h.app.request(`${ORIGIN}/?t=${TOKEN}`, { headers: hostOf(`127.0.0.1:${String(PORT)}`) }),
    ],
  ])("has the security headers on %s", async (_name, call) => {
    const response = await call();
    for (const [name, value] of needed) expect(response.headers.get(name), name).toBe(value);
    const csp = response.headers.get("content-security-policy") ?? "";
    for (const part of [
      "default-src 'self'",
      "img-src 'self' data:",
      "style-src 'self'",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'none'",
    ]) {
      expect(csp, part).toContain(part);
    }
    expect(csp).not.toContain("unsafe");
  });
});

describe("the size of a request", () => {
  it("takes a body up to the limit", async () => {
    const response = await h.ask("/api/echo", { method: "POST", body: "a".repeat(MAX_BODY_BYTES) });
    expect(response.status).toBe(200);
  });

  it("refuses a body that is one byte over, with the shape of an error", async () => {
    const response = await h.ask("/api/echo", {
      method: "POST",
      body: "a".repeat(MAX_BODY_BYTES + 1),
    });
    expect(response.status).toBe(413);
    expect(await bodyOf(response)).toMatchObject({
      error: { code: "INVALID_INPUT", retryable: false },
    });
  });

  it("refuses a body that has no length and grows past the limit", async () => {
    const chunk = new Uint8Array(64 * 1024).fill(97);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent > MAX_BODY_BYTES + chunk.length) return controller.close();
        sent += chunk.length;
        controller.enqueue(chunk);
      },
    });
    const response = await h.ask("/api/echo", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(response.status).toBe(413);
  });
});

describe("what a failure says", () => {
  it("gives a FlawDotError with its code, its message and its flag, and a status of its own", async () => {
    const response = await h.ask("/api/flawdot-error");
    expect(response.status).toBe(409);
    expect(await bodyOf(response)).toEqual({
      error: { code: "LOGIN_REQUIRED", message: "The page needs a login.", retryable: false },
    });
    const limited = await h.ask("/api/rate-limit");
    expect(limited.status).toBe(429);
    expect(await bodyOf(limited)).toMatchObject({ error: { retryable: true } });
  });

  it("tells the browser nothing of an unexpected failure, and writes the stack in the log", async () => {
    const response = await h.ask("/api/unexpected");
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ error: { code: "INTERNAL", retryable: false } });
    for (const leak of ["secret", "someone", "key-sk", "exploded", "at "])
      expect(text).not.toContain(leak);
    expect(h.logs.join("\n")).toContain("exploded");
  });

  it("writes a failure of the kernel in the log, with its stack, and still gives the user its message", async () => {
    const response = await h.ask("/api/kernel-failure");
    expect(response.status).toBe(500);
    expect(await bodyOf(response)).toEqual({
      error: { code: "INTERNAL", message: "The database could not be opened.", retryable: true },
    });
    expect(h.logs.join("\n")).toContain("The database could not be opened.");
  });

  it("does not write a failure that is the fault of the request in the log", async () => {
    await h.ask("/api/flawdot-error");
    await h.ask("/api/rate-limit");
    expect(h.logs).toEqual([]);
  });

  it("answers an unknown path of the API with the shape of an error", async () => {
    const response = await h.ask("/api/nowhere");
    expect(response.status).toBe(404);
    expect(await bodyOf(response)).toMatchObject({
      error: { code: "INVALID_INPUT", message: "Not found." },
    });
  });
});
