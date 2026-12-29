import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import {
  FINGERPRINT,
  PLAN,
  PROJECT,
  RUN_A,
  RUN_B,
  asJson,
  fakeHandle,
  json,
  makeApiHarness,
  startedEvents,
  type ApiHarness,
} from "./support/api.js";

let h: ApiHarness;
beforeEach(async () => {
  h = await makeApiHarness();
});
afterEach(async () => {
  await h.cleanup();
});

const put = (body: unknown) => ({ ...json(body), method: "PUT" });

describe("GET /api/status", () => {
  it("says the version, whether there is a key, the node and the browser, and never the key", async () => {
    const body = await asJson(await h.ask("/api/status"));
    expect(body).toEqual({
      version: "9.9.9",
      hasKey: true,
      node: process.versions.node,
      browserInstalled: true,
    });
  });
});

describe("GET /api/status and the place of the key", () => {
  it.each(["keyring", "file"] as const)(
    "says that the key is kept in the %s, when the store says it",
    async (place) => {
      const local = await makeApiHarness({ keyBackend: place });
      try {
        const body = await asJson(await local.ask("/api/status"));
        expect(body).toMatchObject({ hasKey: true, keyBackend: place });
      } finally {
        await local.cleanup();
      }
    },
  );

  it("says nothing of a place when the store does not say it", async () => {
    const body = await asJson(await h.ask("/api/status"));
    expect(body).not.toHaveProperty("keyBackend");
  });
});

describe("the key", () => {
  it("tests it, tells valid or rejected, and does not send it back", async () => {
    h.apiKey.set.mockResolvedValueOnce("rejected");
    const rejected = await h.ask("/api/key", put({ apiKey: "the-secret-key-123" }));
    expect(await asJson(rejected)).toEqual({ status: "rejected" });
    const valid = await h.ask("/api/key", put({ apiKey: "the-secret-key-123" }));
    expect(await asJson(valid)).toEqual({ status: "valid" });
    expect(h.apiKey.set).toHaveBeenCalledWith("the-secret-key-123");
  });

  it("is not in any answer or log, not even when the request is wrong", async () => {
    const answers = [
      await h.ask("/api/key", put({ apiKey: "the-secret-key-123", extra: 1 })),
      await h.ask("/api/key", put({ apiKey: "the-secret-key-123" })),
      await h.ask("/api/status"),
    ];
    for (const answer of answers) expect(await answer.text()).not.toContain("the-secret-key-123");
    expect(h.logs.join("\n")).not.toContain("the-secret-key-123");
  });

  it("takes ten attempts in fifteen minutes and then asks to wait, until the time passes", async () => {
    for (let i = 0; i < 10; i += 1) {
      expect((await h.ask("/api/key", put({ apiKey: `k${String(i)}` }))).status).toBe(200);
    }
    const blocked = await h.ask("/api/key", put({ apiKey: "k11" }));
    expect(blocked.status).toBe(429);
    expect(await asJson(blocked)).toMatchObject({
      error: { code: "AI_RATE_LIMIT", retryable: true },
    });
    expect(h.apiKey.set).toHaveBeenCalledTimes(10);

    h.clock.now += 15 * 60 * 1000;
    expect((await h.ask("/api/key", put({ apiKey: "k12" }))).status).toBe(200);
  });

  it("clears it", async () => {
    const response = await h.ask("/api/key", { method: "DELETE" });
    expect(await asJson(response)).toEqual({ cleared: true });
    expect(h.apiKey.clear).toHaveBeenCalledOnce();
  });

  it.each([
    {},
    { apiKey: "" },
    { apiKey: 5 },
    { apiKey: "x".repeat(513) },
    { apiKey: "a", extra: true },
  ])("refuses the body %j", async (body) => {
    const response = await h.ask("/api/key", put(body));
    expect(response.status).toBe(400);
    expect(h.apiKey.set).not.toHaveBeenCalled();
  });
});

describe("a body", () => {
  it("must be JSON, and says so for another type, for text that is not JSON and for no body", async () => {
    const other = await h.ask("/api/estimates", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify(PLAN),
    });
    expect(other.status).toBe(400);
    const broken = await h.ask("/api/estimates", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(broken.status).toBe(400);
    expect(await asJson(broken)).toMatchObject({ error: { code: "INVALID_INPUT" } });
    const none = await h.ask("/api/estimates", { method: "POST" });
    expect(none.status).toBe(400);
    expect(h.flawdot.estimate).not.toHaveBeenCalled();
  });
});

describe("the rest of the read routes", () => {
  it("lists the projects", async () => {
    expect(await asJson(await h.ask("/api/projects"))).toEqual({ projects: [{ id: PROJECT }] });
  });

  it("gives the settings and changes some of them, and refuses a key it does not know", async () => {
    expect((await asJson(await h.ask("/api/settings")))["defaultLanguage"]).toBe("en");
    const changed = await h.ask("/api/settings", {
      ...json({ defaultLanguage: "it" }),
      method: "PATCH",
    });
    expect((await asJson(changed))["defaultLanguage"]).toBe("it");
    expect(h.flawdot.settings.update).toHaveBeenCalledWith({ defaultLanguage: "it" });
    const wrong = await h.ask("/api/settings", { ...json({ nothing: 1 }), method: "PATCH" });
    expect(wrong.status).toBe(400);
  });

  it("gives the report of a run, and a failure of the kernel with its code", async () => {
    expect((await h.ask(`/api/runs/${RUN_A}/report`)).status).toBe(200);
    expect(h.flawdot.report).toHaveBeenCalledWith(RUN_A);
    h.flawdot.report.mockRejectedValueOnce(new FlawDotError("INVALID_INPUT", "Run not found."));
    const missing = await h.ask(`/api/runs/${RUN_B}/report`);
    expect(missing.status).toBe(400);
    expect(await asJson(missing)).toEqual({
      error: { code: "INVALID_INPUT", message: "Run not found.", retryable: false },
    });
    expect((await h.ask("/api/runs/not-an-id/report")).status).toBe(400);
  });

  it("gives the history of a project by pages", async () => {
    const runs = Array.from({ length: 5 }, (_, i) => ({ id: `r${String(i)}` }));
    h.flawdot.history.mockResolvedValueOnce(runs.slice(0, 5));
    const second = await asJson(await h.ask(`/api/runs?projectId=${PROJECT}&page=2&pageSize=2`));
    expect(h.flawdot.history).toHaveBeenCalledWith(PROJECT, { limit: 5 });
    expect(second).toEqual({
      runs: [{ id: "r2" }, { id: "r3" }],
      page: 2,
      pageSize: 2,
      hasMore: true,
    });
    h.flawdot.history.mockResolvedValueOnce(runs.slice(0, 3));
    const last = await asJson(await h.ask(`/api/runs?projectId=${PROJECT}&page=2&pageSize=2`));
    expect(last).toMatchObject({ runs: [{ id: "r2" }], hasMore: false });
    const defaults = await asJson(await h.ask(`/api/runs?projectId=${PROJECT}`));
    expect(defaults).toMatchObject({ page: 1, pageSize: 20 });
    expect(h.flawdot.history).toHaveBeenLastCalledWith(PROJECT, { limit: 21 });
  });

  it.each([
    "/api/runs",
    `/api/runs?projectId=${PROJECT}&page=0`,
    `/api/runs?projectId=${PROJECT}&pageSize=51`,
    `/api/runs?projectId=${PROJECT}&pageSize=x`,
    `/api/runs?projectId=${PROJECT}&other=1`,
    "/api/runs?projectId=../etc",
  ])("refuses the query %s", async (path) => {
    expect((await h.ask(path)).status).toBe(400);
  });
});

describe("discovery and the estimate", () => {
  const body = {
    url: "http://localhost:3000",
    coverage: "site",
    viewports: ["desktop"],
    ai: { kind: "none" },
  };

  it("asks the Facade, counts who links to whom for a site, and gives the notes back", async () => {
    h.flawdot.discover.mockResolvedValueOnce({
      origin: "http://localhost:3000",
      totalFound: 90,
      groups: [],
      options: [],
      notes: [{ code: "robots_disallow", message: "The robots.txt disallows 3 pages.", count: 3 }],
    });
    const answer = await asJson(await h.ask("/api/discovery", json(body)));
    expect(answer["notes"]).toEqual([
      { code: "robots_disallow", message: "The robots.txt disallows 3 pages.", count: 3 },
    ]);
    expect(h.flawdot.discover.mock.calls[0]?.[0]).toBe("http://localhost:3000");
    expect(h.flawdot.discover.mock.calls[0]?.[1]).toEqual({
      coverage: "site",
      viewports: ["desktop"],
      ai: { kind: "none" },
      limit: 20,
      countInLinks: true,
    });
  });

  it("does not count the links for one page, and does what the client says when it says", async () => {
    await h.ask("/api/discovery", json({ ...body, coverage: "page" }));
    expect(h.flawdot.discover.mock.calls[0]?.[1]).toMatchObject({ countInLinks: false });
    await h.ask(
      "/api/discovery",
      json({ ...body, countInLinks: false, respectRobots: true, limit: 5 }),
    );
    expect(h.flawdot.discover.mock.calls[1]?.[1]).toMatchObject({
      countInLinks: false,
      respectRobots: true,
      limit: 5,
    });
  });

  it.each([
    {},
    { ...body, extra: 1 },
    { ...body, limit: 0 },
    { ...body, viewports: [] },
    { ...body, url: "" },
  ])("refuses the discovery %j", async (wrong) => {
    expect((await h.ask("/api/discovery", json(wrong))).status).toBe(400);
    expect(h.flawdot.discover).not.toHaveBeenCalled();
  });

  it("gives the estimate of a plan, and refuses one that is not valid", async () => {
    expect(await asJson(await h.ask("/api/estimates", json(PLAN)))).toEqual({
      captures: 1,
      minutes: 1,
    });
    const twice = { ...PLAN, viewports: ["desktop", "desktop"] };
    expect((await h.ask("/api/estimates", json(twice))).status).toBe(400);
    const another = {
      ...PLAN,
      pages: [{ url: "http://other.example/", templateKey: "/", templateSize: 1 }],
    };
    expect((await h.ask("/api/estimates", json(another))).status).toBe(400);
  });
});

describe("the runs", () => {
  it("starts one and answers 202 with its id", async () => {
    const response = await h.ask("/api/runs", json(PLAN));
    expect(response.status).toBe(202);
    expect(await asJson(response)).toEqual({ runId: RUN_A });
    expect(h.flawdot.analyze).toHaveBeenCalledWith(PLAN);
  });

  it("starts only one at a time, and another when the first is over", async () => {
    const first = fakeHandle(RUN_A);
    h.flawdot.analyze.mockReturnValueOnce(first.handle);
    expect((await h.ask("/api/runs", json(PLAN))).status).toBe(202);
    const second = await h.ask("/api/runs", json(PLAN));
    expect(second.status).toBe(409);
    expect(await asJson(second)).toMatchObject({ error: { code: "INVALID_INPUT" } });
    expect(h.flawdot.analyze).toHaveBeenCalledTimes(1);

    first.finish();
    await first.handle.done;
    await new Promise((resolve) => setTimeout(resolve, 0));
    h.flawdot.analyze.mockReturnValueOnce(fakeHandle(RUN_B).handle);
    expect((await h.ask("/api/runs", json(PLAN))).status).toBe(202);
  });

  it("starts nothing for a plan that is not valid, or that says what it must not", async () => {
    for (const wrong of [{}, { ...PLAN, entry: "mcp" }, { ...PLAN, pages: [] }]) {
      expect((await h.ask("/api/runs", json(wrong))).status).toBe(400);
    }
    expect(h.flawdot.analyze).not.toHaveBeenCalled();
  });

  it("gives a failure of the Facade when it starts, with its code, and does not keep the run as going", async () => {
    h.flawdot.analyze.mockImplementationOnce(() => {
      throw new FlawDotError("INVALID_INPUT", "A page appears twice");
    });
    expect((await h.ask("/api/runs", json(PLAN))).status).toBe(400);
    h.flawdot.analyze.mockReturnValueOnce(fakeHandle(RUN_B).handle);
    expect((await h.ask("/api/runs", json(PLAN))).status).toBe(202);
  });

  it("stops a run by its id", async () => {
    expect(await asJson(await h.ask(`/api/runs/${RUN_A}/cancel`, { method: "POST" }))).toEqual({
      outcome: "cancelled",
    });
    expect(h.flawdot.cancelRun).toHaveBeenCalledWith(RUN_A);
    expect((await h.ask("/api/runs/x/cancel", { method: "POST" })).status).toBe(400);
  });

  it("makes a capture again, and not while a run is going", async () => {
    const body = { url: "http://localhost:3000/", viewport: "mobile" };
    const done = await h.ask(`/api/runs/${RUN_A}/retries`, json(body));
    expect(done.status).toBe(202);
    expect(h.flawdot.retryCapture).toHaveBeenCalledWith(RUN_A, "http://localhost:3000/", "mobile");
    const busy = await h.ask(`/api/runs/${RUN_A}/retries`, json(body));
    expect(busy.status).toBe(409);
    expect(
      (await h.ask(`/api/runs/${RUN_B}/retries`, json({ url: "x", viewport: "watch" }))).status,
    ).toBe(400);
  });

  it("says that a retry was refused by the kernel, and keeps the run that it belongs to as it was", async () => {
    const refused = fakeHandle(RUN_A);
    refused.finish();
    const failed = Promise.reject(
      new FlawDotError("INVALID_INPUT", "That capture is not part of the run."),
    );
    failed.catch(() => undefined);
    h.flawdot.retryCapture.mockReturnValueOnce({ ...refused.handle, done: failed });
    const answer = await h.ask(
      `/api/runs/${RUN_A}/retries`,
      json({ url: "http://localhost:3000/", viewport: "mobile" }),
    );
    expect(answer.status).toBe(400);
    expect(await asJson(answer)).toMatchObject({
      error: { message: "That capture is not part of the run." },
    });
    // Nothing is going, so the next run can start.
    h.flawdot.analyze.mockReturnValueOnce(fakeHandle(RUN_B).handle);
    expect((await h.ask("/api/runs", json(PLAN))).status).toBe(202);
  });

  it("ignores a problem, or brings it back, and refuses a change that is not one", async () => {
    const change = {
      runId: RUN_A,
      fingerprint: FINGERPRINT,
      change: { kind: "ignored", reason: "false_positive" },
    };
    expect((await h.ask("/api/finding-states", put(change))).status).toBe(200);
    expect(h.flawdot.setFindingState).toHaveBeenCalledWith({ ...change, scope: "run" });
    for (const wrong of [
      { ...change, fingerprint: "x" },
      { ...change, change: { kind: "gone" } },
      { ...change, scope: "some" },
    ]) {
      expect((await h.ask("/api/finding-states", put(wrong))).status).toBe(400);
    }
  });

  it("takes a login of a site and says whether it was saved", async () => {
    const answer = await asJson(
      await h.ask("/api/login-sessions", json({ url: "http://localhost:3000" })),
    );
    expect(answer).toEqual({ saved: true, projectId: PROJECT });
    expect((await h.ask("/api/login-sessions", json({ url: "" }))).status).toBe(400);
  });
});

describe("the events of a run", () => {
  async function readEvents(path: string, lastEventId?: string) {
    const response = await h.ask(
      path,
      lastEventId === undefined ? {} : { headers: { "last-event-id": lastEventId } },
    );
    const text = await response.text();
    const events = text
      .split("\n\n")
      .filter((chunk) => chunk.includes("event:"))
      .map((chunk) =>
        Object.fromEntries(
          chunk.split("\n").flatMap((line) => {
            const at = line.indexOf(": ");
            return at < 0 ? [] : [[line.slice(0, at), line.slice(at + 2)] as const];
          }),
        ),
      );
    return { response, events };
  }

  async function startRun(runId: string) {
    const run = fakeHandle(runId, startedEvents(runId));
    h.flawdot.analyze.mockReturnValueOnce(run.handle);
    await h.ask("/api/runs", json(PLAN));
    return run;
  }

  it("sends every event in order with its place as id, and ends when the run does", async () => {
    const run = await startRun(RUN_A);
    run.finish();
    const { response, events } = await readEvents(`/api/runs/${RUN_A}/events`);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(events.map((event) => event["event"])).toEqual(["run_started", "phase", "capture_done"]);
    expect(events.map((event) => event["id"])).toEqual(["0", "1", "2"]);
    expect(JSON.parse(events[2]?.["data"] ?? "{}")).toMatchObject({
      type: "capture_done",
      findings: 2,
    });
  });

  it("goes on after the last event that the browser got, without losing or repeating one", async () => {
    const run = await startRun(RUN_A);
    run.finish();
    const { events } = await readEvents(`/api/runs/${RUN_A}/events`, "0");
    expect(events.map((event) => event["id"])).toEqual(["1", "2"]);
    const none = await readEvents(`/api/runs/${RUN_A}/events`, "2");
    expect(none.events).toEqual([]);
    const odd = await readEvents(`/api/runs/${RUN_A}/events`, "banana");
    expect(odd.events).toHaveLength(3);
  });

  it("has the security headers, and says 404 for a run that is not going in this session", async () => {
    const run = await startRun(RUN_A);
    run.finish();
    const { response } = await readEvents(`/api/runs/${RUN_A}/events`);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const other = await h.ask(`/api/runs/${RUN_B}/events`);
    expect(other.status).toBe(404);
    expect((await h.ask("/api/runs/nope/events")).status).toBe(400);
  });
});

describe("the exports and the files", () => {
  it("makes the file, says its id and where to get it, and serves it with the type it was registered with", async () => {
    const made = await asJson(await h.ask("/api/exports", json({ runId: RUN_A, format: "png" })));
    expect(made["exportId"]).toBe(`${RUN_A}-png`);
    const files = made["files"] as { id: string; name: string; mediaType: string; url: string }[];
    expect(files).toEqual([
      {
        id: "export-shot_report.png",
        name: "shot_report.png",
        mediaType: "image/png",
        url: `/api/files/${RUN_A}/export-shot_report.png`,
      },
    ]);
    const file = await h.ask(files[0]?.url ?? "");
    expect(file.status).toBe(200);
    expect(file.headers.get("content-type")).toBe("image/png");
    expect(file.headers.get("content-disposition")).toContain('filename="shot_report.png"');
    expect(await file.text()).toBe("PNG-BYTES");
  });

  it("does not offer a format that has no exporter, and refuses one that does not exist", async () => {
    expect((await h.ask("/api/exports", json({ runId: RUN_A, format: "pdf" }))).status).toBe(400);
    expect((await h.ask("/api/exports", json({ runId: RUN_A, format: "docx" }))).status).toBe(400);
    expect((await h.ask("/api/exports", json({ runId: "x", format: "png" }))).status).toBe(400);
  });

  it("never serves a file that no export made, whatever the id says", async () => {
    await h.ask("/api/exports", json({ runId: RUN_A, format: "png" }));
    for (const id of [
      "export-other.pdf",
      "export-..%2F..%2Foutside.txt",
      "export-%2e%2e%2foutside.txt",
      "export-shot_report.png%00.pdf",
      "export-C%3A%5CWindows%5Cwin.ini",
      "../outside.txt",
      "screenshot-0",
      "annotated-0",
      "screenshot-99999",
      "nothing",
    ]) {
      const response = await h.ask(`/api/files/${RUN_A}/${id}`);
      expect(response.status, id).toBe(404);
      expect(await response.text(), id).not.toContain("NOT FOR THE BROWSER");
    }
    expect((await h.ask(`/api/files/${RUN_B}/export-shot_report.png`)).status).toBe(404);
    expect((await h.ask("/api/files/not-a-run/export-shot_report.png")).status).toBe(400);
  });

  it("serves the pictures of a report by their place, as PNG", async () => {
    const path = `${h.dir}/exports/shot_report.png`;
    h.flawdot.report.mockResolvedValue({
      run: { id: RUN_A },
      pages: [
        { screenshot: { path }, annotatedPath: path },
        { screenshot: null, annotatedPath: null },
      ],
    });
    for (const id of ["screenshot-0", "annotated-0"]) {
      const response = await h.ask(`/api/files/${RUN_A}/${id}`);
      expect(response.status, id).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
    }
    expect((await h.ask(`/api/files/${RUN_A}/screenshot-1`)).status).toBe(404);
    expect((await h.ask(`/api/files/${RUN_A}/screenshot-2`)).status).toBe(404);
  });
});
