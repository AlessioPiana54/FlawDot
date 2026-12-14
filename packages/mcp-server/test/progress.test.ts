import { afterEach, describe, expect, it } from "vitest";
import { defaultSettings, singlePagePlan, type ProgressEvent } from "@flawdot/core-model";
import { createDiscoveryMemory } from "../src/discoveries.js";
import { createLoginRegistry } from "../src/logins.js";
import { createRequestQueue } from "../src/request-queue.js";
import { createRunRegistry, type Progress } from "../src/runs.js";
import { createNextTool } from "../src/tools/next.js";
import { R1, connect, type Connected } from "./support/connect.js";
import { fakeHandle } from "./support/fake-handle.js";
import { makeReport } from "./support/report.js";
import { stubKernel } from "./support/stub-kernel.js";

const URL = "http://localhost:3000/";
const plan = singlePagePlan(URL, {
  viewports: ["desktop", "mobile"],
  language: "en",
  ai: { kind: "none" },
});
const done = (viewport: "desktop" | "mobile"): ProgressEvent => ({
  type: "capture_done",
  runId: R1,
  url: URL,
  viewport,
  findings: 0,
  costUsd: null,
});
const failed: ProgressEvent = {
  type: "capture_failed",
  runId: R1,
  url: URL,
  viewport: "mobile",
  error: { code: "UNREACHABLE", message: "no", retryable: true },
};
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

describe("subscribe, on a run of the registry", () => {
  it("tells the new count after each capture that is done or failed, and nothing for other events", async () => {
    const registry = createRunRegistry();
    const handle = fakeHandle(R1);
    const run = registry.start(plan, () => handle);
    const seen: Progress[] = [];
    run.subscribe((progress) => seen.push(progress));

    handle.emit({ type: "phase", runId: R1, url: URL, viewport: "desktop", phase: "capture" });
    handle.emit(done("desktop"));
    handle.emit(failed);
    await settle();

    expect(seen).toEqual([
      { total: 2, done: 1, failed: 0 },
      { total: 2, done: 1, failed: 1 },
    ]);
  });

  it("stops telling when the listener is taken away, and a listener that throws does not stop the others", async () => {
    const registry = createRunRegistry();
    const handle = fakeHandle(R1);
    const run = registry.start(plan, () => handle);
    const first: Progress[] = [];
    const second: Progress[] = [];
    const off = run.subscribe((progress) => first.push(progress));
    run.subscribe(() => {
      throw new Error("a listener that fails");
    });
    run.subscribe((progress) => second.push(progress));

    handle.emit(done("desktop"));
    await settle();
    off();
    handle.emit(done("mobile"));
    await settle();

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(2);
  });
});

describe("flawdot_next, with someone who wants to know how far it is", () => {
  function setup() {
    const runs = createRunRegistry();
    const handle = fakeHandle(R1);
    runs.start(plan, () => handle);
    const tool = createNextTool({
      flawdot: {
        ...stubKernel(),
        analyze: () => handle,
        report: () => Promise.resolve(makeReport()),
      },
      settings: { get: () => Promise.resolve(defaultSettings()) },
      images: () => Promise.reject(new Error("not needed")),
      ai: { kind: "none" },
      inbox: createRequestQueue(),
      log: () => undefined,
      runs,
      discoveries: createDiscoveryMemory(),
      logins: createLoginRegistry(),
      waitMs: 60,
    });
    return { tool, handle };
  }

  it("tells the captures done so far while it waits, with the total", async () => {
    const { tool, handle } = setup();
    const updates: { progress: number; total: number; message: string }[] = [];

    const waiting = tool.run(
      { runId: R1 },
      { signal: new AbortController().signal, progress: (update) => updates.push(update) },
    );
    handle.emit(done("desktop"));
    handle.emit(failed);
    await waiting;

    expect(updates.map((update) => [update.progress, update.total])).toEqual([
      [1, 2],
      [2, 2],
    ]);
    expect(updates[0]?.message).toMatch(/1 of 2/);
  });

  it("works the same with nobody to tell", async () => {
    const { tool, handle } = setup();

    const waiting = tool.run({ runId: R1 }, { signal: new AbortController().signal });
    handle.emit(done("desktop"));

    await expect(waiting).resolves.toMatchObject({ content: [{ type: "text" }] });
  });

  it("stops listening when the call ends, so a later capture tells nobody", async () => {
    const { tool, handle } = setup();
    const updates: number[] = [];

    await tool.run(
      { runId: R1 },
      { signal: new AbortController().signal, progress: (update) => updates.push(update.progress) },
    );
    handle.emit(done("desktop"));
    await settle();

    expect(updates).toEqual([]);
  });
});

describe("flawdot_next, through the protocol", () => {
  let current: Connected | undefined;
  afterEach(async () => {
    await current?.close();
    current = undefined;
  });

  it("sends a progress notification to a client that asked for them, and none to one that did not", async () => {
    current = await connect({ nextWaitMs: 200 });
    await current.client.callTool({ name: "flawdot_analyze", arguments: { url: URL } });
    const seen: number[] = [];

    const waiting = current.client.callTool(
      { name: "flawdot_next", arguments: { runId: R1 } },
      { onprogress: (progress) => seen.push(progress.progress) },
    );
    await settle();
    current.handles[0]?.emit(done("desktop"));
    await waiting;
    await settle();

    expect(seen).toEqual([1]);
  });

  it("does not fail the call when the notification cannot be sent", async () => {
    current = await connect({ nextWaitMs: 100 });
    await current.client.callTool({ name: "flawdot_analyze", arguments: { url: URL } });

    const waiting = current.client.callTool({ name: "flawdot_next", arguments: { runId: R1 } });
    current.handles[0]?.emit(done("desktop"));

    await expect(waiting).resolves.toMatchObject({ content: [{ type: "text" }] });
  });
});
