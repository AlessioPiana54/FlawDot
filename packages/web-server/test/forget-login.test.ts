import { describe, expect, it } from "vitest";
import { makeApiHarness, PROJECT } from "./support/api.js";

describe("forgetting the login of a site", () => {
  it("is DELETE on the project, and says it was forgotten", async () => {
    const h = await makeApiHarness();
    try {
      const response = await h.ask(`/api/login-sessions/${encodeURIComponent(PROJECT)}`, {
        method: "DELETE",
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ forgotten: true });
      expect(h.flawdot.forgetLogin).toHaveBeenCalledWith(PROJECT);
    } finally {
      await h.cleanup();
    }
  });

  it("refuses an id that is not a project, and forgets nothing", async () => {
    const h = await makeApiHarness();
    try {
      const response = await h.ask("/api/login-sessions/..%2Fetc", { method: "DELETE" });
      expect(response.status).toBe(400);
      expect(h.flawdot.forgetLogin).not.toHaveBeenCalled();
    } finally {
      await h.cleanup();
    }
  });
});
