import { describe, expect, it } from "vitest";
import { createApiClient } from "../src/api-client.js";

describe("forgetLogin", () => {
  it("is DELETE on the project, and checks the answer", async () => {
    const seen: { url: string; method: string | undefined }[] = [];
    const api = createApiClient({
      fetch: ((url: string, init: RequestInit) => {
        seen.push({ url, method: init.method });
        return Promise.resolve(Response.json({ forgotten: true }));
      }) as never,
    });
    await expect(api.forgetLogin("localhost~3000")).resolves.toBeUndefined();
    expect(seen).toEqual([{ url: "/api/login-sessions/localhost~3000", method: "DELETE" }]);
  });
});
