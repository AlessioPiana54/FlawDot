// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createApiClient } from "../src/api-client.js";
import { pageHeaders, withPageSecret } from "../src/page-secret.js";

const setMeta = (content: string) => {
  const meta = document.createElement("meta");
  meta.name = "flawdot-page";
  meta.content = content;
  document.head.append(meta);
};
afterEach(() => {
  document.head.querySelectorAll('meta[name="flawdot-page"]').forEach((one) => one.remove());
});

describe("the secret of the page", () => {
  it("adds nothing when the page has no secret", () => {
    expect(pageHeaders()).toEqual({});
    expect(withPageSecret("/api/x")).toBe("/api/x");
  });

  it("sends the secret in a header on every call, and in the address for what cannot send a header", async () => {
    setMeta("a b&c");
    expect(pageHeaders()).toEqual({ "x-flawdot-page": "a b&c" });
    expect(withPageSecret("/api/runs/1/events")).toBe("/api/runs/1/events?p=a%20b%26c");
    expect(withPageSecret("/api/x?y=1")).toBe("/api/x?y=1&p=a%20b%26c");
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
    expect(seen?.get("x-flawdot-page")).toBe("a b&c");
  });
});
