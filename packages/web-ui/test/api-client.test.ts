import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient } from "../src/api-client.js";

const SETTINGS = {
  weights: { ui: 0.25, ux: 0.25, accessibility: 0.25, conversion: 0.25 },
  defaultLanguage: "en",
  aiTier: "accurate",
  viewports: ["desktop", "mobile"],
  captureLimits: { maxElements: 300, maxHeight: 15000 },
};
const STATUS = { version: "1.2.3", hasKey: false, node: "24.0.0", browserInstalled: true };

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function client(reply: () => Response | Promise<Response>) {
  const fetchImpl = vi.fn((_input: unknown, _init?: RequestInit) => Promise.resolve(reply()));
  return { api: createApiClient({ fetch: fetchImpl as unknown as typeof fetch }), fetchImpl };
}

describe("the API client", () => {
  it("asks for the status with the cookie of the page and gives it checked", async () => {
    const { api, fetchImpl } = client(() => answer(200, STATUS));
    expect(await api.status()).toEqual(STATUS);
    const [path, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/status");
    expect(init).toMatchObject({ method: "GET", credentials: "same-origin" });
  });

  it("gives the settings, and changes some of them with a JSON body", async () => {
    const { api, fetchImpl } = client(() => answer(200, SETTINGS));
    expect(await api.settings.get()).toEqual(SETTINGS);
    await api.settings.update({ defaultLanguage: "it" });
    const [path, init] = fetchImpl.mock.calls[1] as [string, RequestInit];
    expect(path).toBe("/api/settings");
    expect(init.method).toBe("PATCH");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(init.body).toBe('{"defaultLanguage":"it"}');
  });

  it("does not send a change that the settings do not have", () => {
    const { api, fetchImpl } = client(() => answer(200, SETTINGS));
    expect(() => api.settings.update({ nothing: 1 } as never)).toThrow();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("gives the message that the server wrote, with its code and whether to try again", async () => {
    const { api } = client(() =>
      answer(429, {
        error: { code: "AI_RATE_LIMIT", message: "Too many attempts.", retryable: true },
      }),
    );
    const error = await api.status().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: "AI_RATE_LIMIT",
      message: "Too many attempts.",
      retryable: true,
      status: 429,
    });
  });

  it("says that the server is not running when nothing answers", async () => {
    const api = createApiClient({
      fetch: (() => Promise.reject(new TypeError("fetch failed"))) as never,
    });
    const error = await api.status().catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      code: "OFFLINE",
      message: "FlawDot stopped. Run `npx flawdot` again.",
    });
  });

  it("does not take a cancel for the server being off: the error is passed on", async () => {
    const controller = new AbortController();
    controller.abort();
    const api = createApiClient({
      fetch: (() => Promise.reject(new DOMException("aborted", "AbortError"))) as never,
    });
    const error = await api.status(controller.signal).catch((caught: unknown) => caught);
    expect(error).not.toBeInstanceOf(ApiError);
  });

  it.each([
    ["an answer that is not JSON", () => new Response("<html>", { status: 200 })],
    ["an error that is not in the shape", () => answer(500, { oops: true })],
    ["an answer that does not follow the schema", () => answer(200, { version: 3 })],
  ])("says that it cannot use %s, without showing what it was", async (_name, reply) => {
    const { api } = client(reply);
    const error = (await api.status().catch((caught: unknown) => caught)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe("UNKNOWN");
    expect(error.message).not.toContain("<html>");
  });

  it("treats a code that it does not know as unknown, and keeps the message", async () => {
    const { api } = client(() =>
      answer(400, {
        error: { code: "SOMETHING_NEW", message: "A new kind of problem.", retryable: false },
      }),
    );
    const error = (await api.status().catch((caught: unknown) => caught)) as ApiError;
    expect(error).toMatchObject({ code: "UNKNOWN", message: "A new kind of problem." });
  });

  it("tests a key by putting it, and gives only the verdict", async () => {
    const { api, fetchImpl } = client(() => answer(200, { status: "rejected" }));
    expect(await api.key.set("some-value")).toBe("rejected");
    const [path, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/key");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe('{"apiKey":"some-value"}');
    const cleared = client(() => answer(200, { cleared: true }));
    await cleared.api.key.clear();
    expect((cleared.fetchImpl.mock.calls[0] as [string, RequestInit])[1].method).toBe("DELETE");
  });

  it("asks discovery with the request, and starts a run with the plan", async () => {
    const found = { origin: "http://localhost:3000", totalFound: 1, groups: [], options: [] };
    const { api, fetchImpl } = client(() => answer(200, found));
    const request = {
      url: "http://localhost:3000",
      coverage: "page",
      viewports: ["desktop"],
      ai: { kind: "none" },
    } as const;
    const result = await api.discover({ ...request, viewports: ["desktop"] });
    expect(result.notes).toEqual([]);
    expect(
      JSON.parse((fetchImpl.mock.calls[0] as [string, { body: string }])[1].body),
    ).toMatchObject({ coverage: "page" });
    const started = client(() => answer(202, { runId: "01ARZ3NDEKTSV4RRFFQ69G5FAV" }));
    const plan = {
      projectOrigin: "http://localhost:3000",
      pages: [],
      viewports: ["desktop"],
      language: "en",
      ai: { kind: "none" },
    } as const;
    expect(await started.api.startRun({ ...plan, viewports: ["desktop"], pages: [] })).toEqual({
      runId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    });
    expect((started.fetchImpl.mock.calls[0] as [string, RequestInit])[0]).toBe("/api/runs");
  });

  it("opens the login of a site and says whether it was saved", async () => {
    const { api, fetchImpl } = client(() =>
      answer(200, { saved: true, projectId: "localhost~3000" }),
    );
    expect(await api.login("http://localhost:3000")).toEqual({
      saved: true,
      projectId: "localhost~3000",
    });
    const [path, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/login-sessions");
    expect(init.body).toBe('{"url":"http://localhost:3000"}');
  });

  it("stops a run and makes a capture again, by the id of the run", async () => {
    const stopped = client(() => answer(200, { outcome: "cancelled" }));
    expect(await stopped.api.cancel("01ARZ3NDEKTSV4RRFFQ69G5FAV")).toBe("cancelled");
    expect((stopped.fetchImpl.mock.calls[0] as [string])[0]).toBe(
      "/api/runs/01ARZ3NDEKTSV4RRFFQ69G5FAV/cancel",
    );
    const again = client(() => answer(202, { runId: "01ARZ3NDEKTSV4RRFFQ69G5FAV" }));
    await again.api.retry("01ARZ3NDEKTSV4RRFFQ69G5FAV", "http://localhost:3000/", "mobile");
    const [path, init] = again.fetchImpl.mock.calls[0] as [string, { body: string }];
    expect(path).toBe("/api/runs/01ARZ3NDEKTSV4RRFFQ69G5FAV/retries");
    expect(JSON.parse(init.body)).toEqual({ url: "http://localhost:3000/", viewport: "mobile" });
  });
});
