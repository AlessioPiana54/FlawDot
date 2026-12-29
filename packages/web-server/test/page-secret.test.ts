import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeHarness, ORIGIN, PAGE_SECRET, PORT, TOKEN, type Harness } from "./support/app.js";

let h: Harness;
beforeEach(async () => {
  h = await makeHarness();
});
afterEach(async () => {
  await h.cleanup();
});

// The cookie goes to every server on 127.0.0.1, so a server of another port that got it could ask this one for anything.
// What it cannot do is read the page that this server gave, where the second secret is.
const cookieOnly = {
  host: `127.0.0.1:${String(PORT)}`,
  cookie: `flawdot_session=${TOKEN}`,
};
const asCookieOnly = (path: string, init: RequestInit = {}) =>
  h.app.request(`${ORIGIN}${path}`, {
    ...init,
    headers: { ...cookieOnly, ...(init.method === undefined ? {} : { origin: ORIGIN }) },
  });

describe("the secret of the page, in addition to the cookie", () => {
  it("refuses an API request that has the cookie and not the secret of the page", async () => {
    const response = await asCookieOnly("/api/ping");
    expect(response.status).toBe(401);
    expect(JSON.stringify(await response.json())).not.toContain(PAGE_SECRET);
  });

  it("refuses a request that changes something with the cookie and a wrong secret", async () => {
    const response = await h.ask("/api/ping", {
      method: "POST",
      headers: { "x-flawdot-page": "not-the-secret" },
    });
    expect(response.status).toBe(401);
  });

  it("takes the secret of the page in the address for a GET, which an event stream and a picture cannot send in a header", async () => {
    const withQuery = await asCookieOnly(`/api/ping?p=${PAGE_SECRET}`);
    expect(withQuery.status).toBe(200);
    const wrong = await asCookieOnly("/api/ping?p=nope");
    expect(wrong.status).toBe(401);
  });

  it("does not take the secret from the address of a request that changes something", async () => {
    const response = await asCookieOnly(`/api/ping?p=${PAGE_SECRET}`, { method: "POST" });
    expect(response.status).toBe(401);
  });

  it("writes the secret in the page that it serves, and only there", async () => {
    const page = await h.ask("/");
    const html = await page.text();
    expect(html).toContain(`<meta name="flawdot-page" content="${PAGE_SECRET}">`);
    const asset = await h.ask("/assets/app.js");
    expect(await asset.text()).not.toContain(PAGE_SECRET);
  });
});
