// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createApiClient } from "../src/api-client.js";
import {
  forgetPageSecret,
  pageHeaders,
  takePageSecret,
  withPageSecret,
} from "../src/page-secret.js";

afterEach(() => {
  forgetPageSecret();
  window.history.replaceState(null, "", "/");
});

describe("the secret of the page", () => {
  it("adds nothing when the page has no secret", () => {
    expect(pageHeaders()).toEqual({});
    expect(withPageSecret("/api/x")).toBe("/api/x");
  });

  it("takes the secret from the fragment of the link, keeps it, and takes it off the address", () => {
    window.history.replaceState(null, "", "/report?x=1#p=abc-DEF_123");
    takePageSecret();
    expect(window.location.hash).toBe("");
    expect(window.location.pathname + window.location.search).toBe("/report?x=1");
    expect(window.sessionStorage.getItem("flawdot-page")).toBe("abc-DEF_123");
    expect(pageHeaders()).toEqual({ "x-flawdot-page": "abc-DEF_123" });
  });

  it("keeps a secret that an earlier load stored, and ignores a fragment that is not the secret", () => {
    window.sessionStorage.setItem("flawdot-page", "kept");
    window.history.replaceState(null, "", "/#section");
    takePageSecret();
    expect(window.location.hash).toBe("#section");
    expect(pageHeaders()).toEqual({ "x-flawdot-page": "kept" });
  });

  it("sends the secret in a header on every call, and in the address for what cannot send a header", async () => {
    window.history.replaceState(null, "", "/#p=a-b_c");
    takePageSecret();
    expect(withPageSecret("/api/runs/1/events")).toBe("/api/runs/1/events?p=a-b_c");
    expect(withPageSecret("/api/x?y=1")).toBe("/api/x?y=1&p=a-b_c");
    let seen: Headers | undefined;
    const api = createApiClient({
      fetch: ((_url: string, init: RequestInit) => {
        seen = new Headers(init.headers);
        return Promise.resolve(
          Response.json({ hasKey: false, version: "1", browserInstalled: true }),
        );
      }) as never,
    });
    await api.status().catch(() => undefined);
    expect(seen?.get("x-flawdot-page")).toBe("a-b_c");
  });
});
