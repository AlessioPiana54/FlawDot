import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { json, makeApiHarness, type ApiHarness } from "./support/api.js";

let h: ApiHarness;
beforeEach(async () => {
  h = await makeApiHarness();
});
afterEach(async () => {
  await h.cleanup();
});

const body = {
  url: "http://localhost:3000",
  coverage: "site",
  viewports: ["desktop"],
  ai: { kind: "none" },
};
const answerOf = async (response: Response) =>
  (await response.json()) as { active: boolean; progress: unknown };

describe("GET /api/discovery/progress", () => {
  it("says there is no search when nothing is going on", async () => {
    expect(await answerOf(await h.ask("/api/discovery/progress"))).toEqual({
      active: false,
      progress: null,
    });
  });

  it("says where the search is while it goes on, and nothing again when it ends", async () => {
    let release: () => void = () => undefined;
    h.flawdot.discover.mockImplementationOnce(
      (_url: string, _opts: unknown, _signal: unknown, onProgress?: (p: unknown) => void) =>
        new Promise((resolve) => {
          onProgress?.({ step: "browser", done: 2, total: 40 });
          release = () => resolve({ origin: body.url, totalFound: 0, groups: [], options: [] });
        }),
    );
    const search = h.ask("/api/discovery", json(body));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await answerOf(await h.ask("/api/discovery/progress"))).toEqual({
      active: true,
      progress: { step: "browser", done: 2, total: 40 },
    });
    release();
    expect((await search).status).toBe(200);
    expect(await answerOf(await h.ask("/api/discovery/progress"))).toEqual({
      active: false,
      progress: null,
    });
  });

  it("forgets the search when it fails", async () => {
    h.flawdot.discover.mockRejectedValueOnce(new Error("boom"));
    expect((await h.ask("/api/discovery", json(body))).status).toBe(500);
    expect((await answerOf(await h.ask("/api/discovery/progress"))).active).toBe(false);
  });
});
