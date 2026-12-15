import { describe, expect, it, vi } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { makeFinding, runId } from "@flawdot/test-support";
import {
  URL_A,
  URL_B,
  collect,
  elementDraft,
  fakeAnalyzer,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  returning,
  target,
  typesOf,
  type Behaviour,
} from "./support/fakes.js";

const unreachable = (): Behaviour => ({ throws: new FlawDotError("UNREACHABLE", "No answer.") });
const twoPages = () => makePlan({ pages: [target(URL_A), target(URL_B)] });

describe("retryCapture: a capture that failed is made again", () => {
  it("replaces the failed capture of the run by the new one, and the run is completed", async () => {
    const script = { [forPage(URL_A)]: unreachable() };
    const { kernel, storage } = makeKernel({ input: fakeInput(script) });
    const first = kernel.analyze(twoPages());
    const before = await first.done;
    expect(before.captures).toMatchObject({ done: 1, failed: 1 });
    expect((await storage.runs.get(runId(1))).status).toBe("partial");

    delete script[forPage(URL_A)];
    const retry = kernel.retryCapture(runId(1), URL_A, "desktop");
    const after = await retry.done;

    expect(retry.runId).toBe(runId(1));
    expect(after.captures).toMatchObject({ total: 2, done: 2, failed: 0, notRun: 0 });
    const run = await storage.runs.get(runId(1));
    expect(run.status).toBe("completed");
    expect(run.captures?.map((c) => [c.url, c.status])).toEqual([
      [URL_A, "done"],
      [URL_B, "done"],
    ]);
    expect((await kernel.report(runId(1))).pages.map((p) => p.url)).toEqual([URL_A, URL_B]);
  });

  it("tells what happens as a run of one capture: its start, the capture, and the end of the whole run", async () => {
    const script = { [forPage(URL_A)]: unreachable() };
    const { kernel } = makeKernel({ input: fakeInput(script) });
    await kernel.analyze(twoPages()).done;
    delete script[forPage(URL_A)];

    const events = await collect(kernel.retryCapture(runId(1), URL_A, "desktop"));

    expect(typesOf(events)).toEqual([
      "run_started",
      "phase:capture",
      "phase:rules",
      "capture_done",
      "run_finished",
    ]);
    expect(events[0]).toMatchObject({ type: "run_started", runId: runId(1), total: 1 });
    expect(events.at(-1)).toMatchObject({ type: "run_finished", status: "completed" });
  });

  it("is still partial when the capture fails again, and says it again", async () => {
    const { kernel, storage } = makeKernel({
      input: fakeInput({ [forPage(URL_A)]: unreachable() }),
    });
    await kernel.analyze(twoPages()).done;

    const retry = kernel.retryCapture(runId(1), URL_A, "desktop");
    const events = await collect(retry);
    await retry.done;

    expect(typesOf(events)).toEqual([
      "run_started",
      "phase:capture",
      "capture_failed",
      "run_finished",
    ]);
    const run = await storage.runs.get(runId(1));
    expect(run.status).toBe("partial");
    expect(run.captures?.map((c) => c.status)).toEqual(["failed", "done"]);
  });

  it("removes the findings of the first attempt, and keeps those of the other captures and of the new one", async () => {
    const script = { [forPage(URL_A)]: unreachable() };
    const { kernel, storage } = makeKernel({
      input: fakeInput(script),
      analyzers: [returning([elementDraft(1, "critical")])],
    });
    await kernel.analyze(twoPages()).done;
    const [onlyB] = await storage.findings.byRun(runId(1));
    // What a first attempt that failed after saving would have left behind.
    await storage.findings.saveAll([
      makeFinding({
        id: "01ARZ3NDEKTSV4RRFFQ69G5FA1" as never,
        runId: runId(1),
        pageUrl: URL_A,
        viewport: "desktop",
      }),
    ]);
    delete script[forPage(URL_A)];

    await kernel.retryCapture(runId(1), URL_A, "desktop").done;

    const kept = await storage.findings.byRun(runId(1));
    expect(kept.map((f) => f.id)).not.toContain("01ARZ3NDEKTSV4RRFFQ69G5FA1");
    expect(kept.filter((f) => f.pageUrl === URL_B).map((f) => f.id)).toEqual([onlyB?.id]);
    expect(kept.filter((f) => f.pageUrl === URL_A)).toHaveLength(1);
  });

  it("makes the totals again from every capture: the problems to check and the categories", async () => {
    const script = { [forPage(URL_A)]: unreachable() };
    const { kernel, storage } = makeKernel({
      input: fakeInput(script),
      analyzers: [fakeAnalyzer(() => ({ drafts: [], needsReview: 2 }))],
    });
    await kernel.analyze(twoPages()).done;
    expect((await storage.runs.get(runId(1))).needsReview).toBe(2);
    delete script[forPage(URL_A)];

    await kernel.retryCapture(runId(1), URL_A, "desktop").done;

    const run = await storage.runs.get(runId(1));
    expect(run.needsReview).toBe(4);
    expect(run.analyzedCategories).toEqual(["accessibility"]);
  });

  it("starts the AI of the capture afresh: one AI for the retry, with the mode of the run", async () => {
    const script = { [forPage(URL_A)]: unreachable() };
    const modes: string[] = [];
    const { kernel } = makeKernel({
      input: fakeInput(script),
      ai: (mode) => {
        modes.push(mode.kind);
        return { mode: "none", fulfill: async () => "not_analyzed" };
      },
    });
    await kernel.analyze(twoPages()).done;
    delete script[forPage(URL_A)];

    await kernel.retryCapture(runId(1), URL_A, "desktop").done;

    expect(modes).toEqual(["none", "none"]);
  });
});

describe("retryCapture: a run that was cancelled is taken up again", () => {
  it("makes the pairs that were not run, and the run stays cancelled until none is missing", async () => {
    const script: Record<string, Behaviour> = { [forPage(URL_A)]: { hangsUntilAborted: true } };
    const input = fakeInput(script);
    const { kernel, storage } = makeKernel({ input });
    const first = kernel.analyze(twoPages());
    await vi.waitFor(() => expect(input.calls).toHaveLength(1));
    await first.cancel();
    expect((await storage.runs.get(runId(1))).status).toBe("cancelled");
    expect((await storage.runs.get(runId(1))).captures).toEqual([]);
    delete script[forPage(URL_A)];

    await kernel.retryCapture(runId(1), URL_A, "desktop").done;
    expect((await storage.runs.get(runId(1))).status).toBe("cancelled");
    const second = await kernel.retryCapture(runId(1), URL_B, "desktop").done;

    expect(second.captures).toMatchObject({ total: 2, done: 2, notRun: 0 });
    const run = await storage.runs.get(runId(1));
    expect(run.status).toBe("completed");
    expect(run.captures?.map((c) => c.url)).toEqual([URL_A, URL_B]); // the order of the plan, not of the retries
  });

  it("is partial, not cancelled, when the last pair that was missing is made and another failed", async () => {
    const script: Record<string, Behaviour> = {
      [forPage(URL_A)]: unreachable(),
      [forPage(URL_B)]: { hangsUntilAborted: true },
    };
    const input = fakeInput(script);
    const { kernel, storage } = makeKernel({ input, limits: { captures: 2 } });
    const first = kernel.analyze(twoPages());
    await vi.waitFor(() => expect(input.calls).toHaveLength(2));
    await first.cancel();
    delete script[forPage(URL_B)];

    await kernel.retryCapture(runId(1), URL_B, "desktop").done;

    expect((await storage.runs.get(runId(1))).status).toBe("partial");
  });

  it("leaves the run as it was when the retry is cancelled", async () => {
    const script: Record<string, Behaviour> = { [forPage(URL_A)]: unreachable() };
    const input = fakeInput(script);
    const { kernel, storage } = makeKernel({ input });
    await kernel.analyze(twoPages()).done;
    const before = await storage.runs.get(runId(1));
    script[forPage(URL_A)] = { hangsUntilAborted: true };
    const calls = input.calls.length;

    const retry = kernel.retryCapture(runId(1), URL_A, "desktop");
    await vi.waitFor(() => expect(input.calls.length).toBe(calls + 1));
    await retry.cancel();
    const events = await collect(retry);
    const summary = await retry.done;

    expect(await storage.runs.get(runId(1))).toEqual(before);
    expect(summary.captures).toMatchObject({ done: 1, failed: 1 });
    expect(events.at(-1)).toMatchObject({ type: "run_finished", status: "partial" });
  });
});

describe("retryCapture: what it refuses", () => {
  const refused = async (
    retry: ReturnType<ReturnType<typeof makeKernel>["kernel"]["retryCapture"]>,
  ) => {
    const events = await collect(retry);
    const error = await retry.done.then(
      () => undefined,
      (e: unknown) => e,
    );
    return { events, error };
  };

  it("refuses a capture that is done: there is nothing to make again", async () => {
    const { kernel } = makeKernel();
    await kernel.analyze(makePlan()).done;

    const { events, error } = await refused(kernel.retryCapture(runId(1), URL_A, "desktop"));

    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect(events).toEqual([]);
  });

  it.each([
    ["a page that is not in the run", "https://example.com/nowhere", "desktop"],
    ["a viewport that is not in the run", URL_A, "mobile"],
  ])("refuses %s", async (_name, url, viewport) => {
    const { kernel } = makeKernel({ input: fakeInput({ [forPage(URL_A)]: unreachable() }) });
    await kernel.analyze(makePlan()).done;

    const { error } = await refused(kernel.retryCapture(runId(1), url, viewport as "desktop"));

    expect(error).toMatchObject({ code: "INVALID_INPUT" });
  });

  it("refuses a run that does not exist, and gives its id back all the same", async () => {
    const { kernel } = makeKernel();

    const retry = kernel.retryCapture(runId(9), URL_A, "desktop");
    const { error } = await refused(retry);

    expect(retry.runId).toBe(runId(9));
    expect(error).toMatchObject({ code: "INVALID_INPUT" });
  });

  it("refuses a run that is still going, and does not touch it", async () => {
    const input = fakeInput({ [forPage(URL_A)]: { hangsUntilAborted: true } });
    const { kernel, storage } = makeKernel({ input });
    const running = kernel.analyze(makePlan());
    await vi.waitFor(() => expect(input.calls).toHaveLength(1));

    const { error } = await refused(kernel.retryCapture(runId(1), URL_A, "desktop"));

    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect((await storage.runs.get(runId(1))).status).toBe("running");
    await running.cancel();
  });

  it("refuses a second retry of a run while one is going", async () => {
    const script: Record<string, Behaviour> = {
      [forPage(URL_A)]: unreachable(),
      [forPage(URL_B)]: unreachable(),
    };
    const input = fakeInput(script);
    const { kernel } = makeKernel({ input });
    await kernel.analyze(twoPages()).done;
    script[forPage(URL_A)] = { hangsUntilAborted: true };
    delete script[forPage(URL_B)];
    const calls = input.calls.length;
    const first = kernel.retryCapture(runId(1), URL_A, "desktop");
    await vi.waitFor(() => expect(input.calls.length).toBe(calls + 1));

    const { error } = await refused(kernel.retryCapture(runId(1), URL_B, "desktop"));

    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    await first.cancel();
    // The first is over, so the place is free again.
    await kernel.retryCapture(runId(1), URL_B, "desktop").done;
  });
});

describe("retryCapture: the run that another change saved while the capture was made", () => {
  it("is written back with that change, not with the run as it was when the retry began", async () => {
    let open!: () => void;
    const hold = new Promise<void>((resolve) => {
      open = resolve;
    });
    const script: Record<string, Behaviour> = { [forPage(URL_A)]: unreachable() };
    const { kernel, storage } = makeKernel({ input: fakeInput(script) });
    await kernel.analyze(twoPages()).done;
    script[forPage(URL_A)] = { gate: hold };

    const retry = kernel.retryCapture(runId(1), URL_A, "desktop");
    await vi.waitFor(async () => expect((await storage.runs.get(runId(1))).status).toBe("partial"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    const during = await storage.runs.get(runId(1));
    await storage.runs.save({ ...during, promptVersions: { "saved-meanwhile": "v9" } });
    open();
    await retry.done;

    expect((await storage.runs.get(runId(1))).promptVersions).toMatchObject({
      "saved-meanwhile": "v9",
    });
  });
});

describe("retryCapture: the end of a retry", () => {
  it("lets another retry start as soon as run_finished is told, not after the summary", async () => {
    const script: Record<string, Behaviour> = { [forPage(URL_A)]: unreachable() };
    const { kernel } = makeKernel({ input: fakeInput(script) });
    await kernel.analyze(twoPages()).done;
    delete script[forPage(URL_A)];
    const first = kernel.retryCapture(runId(1), URL_A, "desktop");

    for await (const event of first.events) {
      if (event.type === "run_finished") {
        // What a screen does when it hears the end: ask for the next thing, at once.
        const next = kernel.retryCapture(runId(1), URL_A, "desktop");
        // The pair is done now, so it is refused for that, not because the first retry is "still going on".
        await expect(next.done).rejects.toMatchObject({
          message: expect.stringContaining("already captured") as unknown as string,
        });
      }
    }
    await first.done;
  });

  it("saves a run that a dead process left running as partial when the retry is cancelled", async () => {
    const script: Record<string, Behaviour> = {};
    const input = fakeInput(script);
    const { kernel, storage } = makeKernel({ input });
    await kernel.analyze(twoPages()).done;
    const run = await storage.runs.get(runId(1));
    await storage.runs.save({
      ...run,
      status: "running",
      finishedAt: null,
      captures: run.captures?.filter((c) => c.url !== URL_A),
    });
    script[forPage(URL_A)] = { hangsUntilAborted: true };
    const calls = input.calls.length;

    const retry = kernel.retryCapture(runId(1), URL_A, "desktop");
    await vi.waitFor(() => expect(input.calls).toHaveLength(calls + 1));
    await retry.cancel();

    expect((await storage.runs.get(runId(1))).status).toBe("partial");
  });
});
