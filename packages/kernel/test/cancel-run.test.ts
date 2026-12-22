import { describe, expect, it, vi } from "vitest";
import { FlawDotError, type Run } from "@flawdot/core-model";
import { findingId, runId } from "@flawdot/test-support";
import {
  URL_A,
  URL_B,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  target,
  type Behaviour,
} from "./support/fakes.js";

// Two processes of FlawDot (the app and the MCP server) share one database. A run lives in the process that makes it:
// the other can ask it to stop, and a run whose process is gone is ended by whoever finds it.
const twoPages = () => makePlan({ pages: [target(URL_A), target(URL_B)] });
const FAST = { heartbeatMs: 10, stopCheckMs: 5, orphanAfterMs: 30_000 };
const hangs = (): Behaviour => ({ hangsUntilAborted: true });

/** A run that is going in a process that makes it: page A is captured, page B waits for the stop. */
async function runInOneProcess() {
  const script: Record<string, Behaviour> = { [forPage(URL_B)]: hangs() };
  const input = fakeInput(script);
  const owner = makeKernel({ input, liveness: FAST });
  const handle = owner.kernel.analyze(twoPages());
  await vi.waitFor(() => expect(input.calls).toHaveLength(2));
  return { owner, handle };
}

/** A run that a process that died left going: no beat, and the captures that it had. */
async function orphanRun() {
  const made = makeKernel();
  await made.kernel.analyze(twoPages()).done;
  const run = await made.storage.runs.get(runId(1));
  const captures = run.captures?.filter((outcome) => outcome.url === URL_A);
  const { heartbeatAt: _beat, ...rest } = run;
  await made.storage.runs.save({
    ...rest,
    status: "running",
    finishedAt: null,
    ...(captures === undefined ? {} : { captures }),
  } as Run);
  return made;
}

describe("cancelRun: a run that another process makes", () => {
  it("is asked to stop, sees it within a moment, and ends as cancelled with the captures that were done", async () => {
    const { owner, handle } = await runInOneProcess();
    const other = makeKernel({ over: owner, liveness: FAST });

    expect(await other.kernel.cancelRun(runId(1))).toBe("requested");
    const summary = await handle.done;

    const run = await owner.storage.runs.get(runId(1));
    expect(run.status).toBe("cancelled");
    expect(summary.captures).toMatchObject({ done: 1 });
    expect(run.captures?.map((outcome) => outcome.url)).toEqual([URL_A]);
    expect(await owner.storage.runs.cancelRequested(runId(1))).toBe(false);
  });

  it("says in its report that it is alive, and shows what it has captured so far", async () => {
    const { owner, handle } = await runInOneProcess();
    const other = makeKernel({ over: owner, liveness: FAST });

    await vi.waitFor(async () => {
      const report = await other.kernel.report(runId(1));
      expect(report.run).toMatchObject({ status: "running", liveness: "alive" });
      expect(report.pages.filter((page) => page.status === "done")).toHaveLength(1);
    });
    await handle.cancel();
  });

  it("is not made again by another process while it is alive", async () => {
    const { owner, handle } = await runInOneProcess();
    const other = makeKernel({ over: owner });

    await expect(other.kernel.retryCapture(runId(1), URL_B, "desktop").done).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await handle.cancel();
  });

  it("is stopped at once when this process is the one that makes it", async () => {
    const { owner, handle } = await runInOneProcess();

    expect(await owner.kernel.cancelRun(runId(1))).toBe("cancelling");
    await handle.done;
    expect((await owner.storage.runs.get(runId(1))).status).toBe("cancelled");
  });

  it("stops when somebody else has ended the run: it does not go on making what nobody wants", async () => {
    const { owner, handle } = await runInOneProcess();
    const run = await owner.storage.runs.get(runId(1));
    await owner.storage.runs.saveIfRunning({
      ...run,
      status: "cancelled",
      finishedAt: owner.clock.now().toISOString(),
    });

    await handle.done;
    expect((await owner.storage.runs.get(runId(1))).status).toBe("cancelled");
  });
});

describe("a process that was slow, and whose run was closed as an orphan", () => {
  it("does not overwrite the end that was saved, and tells the status that stands", async () => {
    const { owner, handle } = await runInOneProcess();
    const run = await owner.storage.runs.get(runId(1));
    await owner.storage.runs.saveIfRunning({
      ...run,
      status: "partial",
      finishedAt: owner.clock.now().toISOString(),
    });

    const events = [];
    for await (const event of handle.events) events.push(event);
    await handle.done;

    expect((await owner.storage.runs.get(runId(1))).status).toBe("partial");
    expect(events.at(-1)).toMatchObject({ type: "run_finished", status: "partial" });
  });
});

describe("a capture made again for a run that nobody makes", () => {
  it("takes the run: it beats, so nobody closes it, and a stop that is asked ends it as partial", async () => {
    const made = await orphanRun();
    const script: Record<string, Behaviour> = { [forPage(URL_B)]: hangs() };
    const input = fakeInput(script);
    const retrying = makeKernel({ over: made, input, liveness: FAST });
    const handle = retrying.kernel.retryCapture(runId(1), URL_B, "desktop");
    await vi.waitFor(() => expect(input.calls).toHaveLength(1));

    expect((await made.kernel.report(runId(1))).run.liveness).toBe("alive");
    expect(await made.kernel.cancelRun(runId(1))).toBe("requested");
    await handle.done;

    expect((await made.storage.runs.get(runId(1))).status).toBe("partial");
  });
});

describe("two captures made again for the same run that nobody makes", () => {
  it("are not both let in: one takes the run, the other is told that it is going", async () => {
    const made = await orphanRun();
    const one = makeKernel({ over: made, liveness: FAST });
    const two = makeKernel({ over: made, liveness: FAST });

    const results = await Promise.allSettled([
      one.kernel.retryCapture(runId(1), URL_B, "desktop").done,
      two.kernel.retryCapture(runId(1), URL_B, "desktop").done,
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.status === "rejected" ? (rejected.reason as FlawDotError).code : "").toBe(
      "INVALID_INPUT",
    );
  });
});

describe("findings that a slow process saved after its run was closed", () => {
  /** The run is closed, then the process that was slow saves a finding of the page that the run never captured. */
  async function closedWithLateFinding() {
    const made = await orphanRun();
    expect(await made.kernel.cancelRun(runId(1))).toBe("closed");
    const [first] = await made.storage.findings.byRun(runId(1));
    expect(first).toBeDefined();
    await made.storage.findings.saveAll([
      {
        ...(first as NonNullable<typeof first>),
        id: findingId(99),
        pageUrl: URL_B,
        fingerprint: "e".repeat(64),
        source: { kind: "ai", model: "late-model", confidence: 0.9 },
      },
    ]);
    return made;
  }

  it("do not count in the report of a run that says that page was never made", async () => {
    const made = await closedWithLateFinding();
    const report = await made.kernel.report(runId(1));
    expect(report.appendix.models).not.toContain("late-model");
  });

  it("cannot be ignored: they are not a problem of that run", async () => {
    const made = await closedWithLateFinding();
    await expect(
      made.kernel.setFindingState({
        runId: runId(1),
        fingerprint: "e".repeat(64),
        change: { kind: "ignored", reason: "false_positive" },
        scope: "run",
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});

describe("cancelRun: a run whose process is gone", () => {
  it("is an orphan when it never beat, and the report says so", async () => {
    const made = await orphanRun();
    expect((await made.storage.runs.get(runId(1))).heartbeatAt).toBeUndefined();
    expect((await made.kernel.report(runId(1))).run.liveness).toBe("orphaned");
  });

  it("is an orphan when its last beat is older than 30 seconds, and alive before that", async () => {
    const made = await orphanRun();
    await made.storage.runs.heartbeat(runId(1), made.clock.now());
    expect((await made.kernel.report(runId(1))).run.liveness).toBe("alive");
    made.clock.advance(30_001);
    expect((await made.kernel.report(runId(1))).run.liveness).toBe("orphaned");
  });

  it("is closed as cancelled with the captures it had, and what it never finished is taken away", async () => {
    const made = await orphanRun();
    const before = await made.storage.findings.byRun(runId(1));
    expect(before.some((finding) => finding.pageUrl === URL_B)).toBe(true);

    expect(await made.kernel.cancelRun(runId(1))).toBe("closed");

    const run = await made.storage.runs.get(runId(1));
    expect(run.status).toBe("cancelled");
    expect(run.finishedAt).not.toBeNull();
    expect(run.captures?.map((outcome) => outcome.url)).toEqual([URL_A]);
    const after = await made.storage.findings.byRun(runId(1));
    expect(after.some((finding) => finding.pageUrl === URL_B)).toBe(false);
    expect(after.some((finding) => finding.pageUrl === URL_A)).toBe(true);
    expect((await made.kernel.report(runId(1))).run.status).toBe("cancelled");
  });

  it("is not closed when its process only beat late, but beats now: the request to stop is written instead", async () => {
    const made = await orphanRun();
    await made.storage.runs.heartbeat(runId(1), made.clock.now());

    expect(await made.kernel.cancelRun(runId(1))).toBe("requested");
    expect((await made.storage.runs.get(runId(1))).status).toBe("running");
  });

  it("is left as it is when its process ended it while it was being closed here", async () => {
    const made = makeKernel();
    await made.kernel.analyze(twoPages()).done;
    const run = await made.storage.runs.get(runId(1));
    const { heartbeatAt: _beat, ...rest } = run;
    await made.storage.runs.save({ ...rest, status: "running", finishedAt: null } as Run);
    const lost = makeKernel({
      over: made,
      wrap: (storage) => ({
        ...storage,
        runs: { ...storage.runs, saveIfRunning: () => Promise.resolve(false) },
      }),
    });
    const findings = (await made.storage.findings.byRun(runId(1))).length;

    expect(await lost.kernel.cancelRun(runId(1))).toBe("finished");
    expect((await made.storage.findings.byRun(runId(1))).length).toBe(findings);
  });

  it("is made again by a retry of a capture, and the run is ended by it", async () => {
    const made = await orphanRun();
    await expect(made.kernel.retryCapture(runId(1), URL_B, "desktop").done).resolves.toBeDefined();
    expect((await made.storage.runs.get(runId(1))).status).toBe("completed");
  });
});

describe("cancelRun: what is not going", () => {
  it("says that a run that is over is finished, and asks for nothing", async () => {
    const made = makeKernel();
    await made.kernel.analyze(makePlan()).done;

    expect(await made.kernel.cancelRun(runId(1))).toBe("finished");
    expect(await made.storage.runs.cancelRequested(runId(1))).toBe(false);
  });

  it("refuses a run that does not exist", async () => {
    const made = makeKernel();
    await expect(made.kernel.cancelRun(runId(9))).rejects.toBeInstanceOf(FlawDotError);
    await expect(made.kernel.cancelRun(runId(9))).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});

describe("the beat of a run that is going", () => {
  it("says that the run is alive, and writes the captures that are done while the rest goes on", async () => {
    const { owner, handle } = await runInOneProcess();

    await vi.waitFor(async () => {
      const run = await owner.storage.runs.get(runId(1));
      expect(run.heartbeatAt).toBeDefined();
      expect(run.captures?.map((outcome) => outcome.url)).toEqual([URL_A]);
    });
    await handle.cancel();
  });

  it("says that the run is alive from the first moment, before the first beat", async () => {
    const script: Record<string, Behaviour> = { [forPage(URL_B)]: hangs() };
    const input = fakeInput(script);
    const owner = makeKernel({ input });
    const handle = owner.kernel.analyze(twoPages());
    await vi.waitFor(() => expect(input.calls).toHaveLength(2));

    expect((await owner.kernel.report(runId(1))).run.liveness).toBe("alive");
    await handle.cancel();
  });

  it("ends its timers when the run ends", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const made = makeKernel();
      await made.kernel.analyze(makePlan()).done;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves no beat on a run that is over", async () => {
    const made = makeKernel();
    await made.kernel.analyze(makePlan()).done;
    expect((await made.storage.runs.get(runId(1))).heartbeatAt).toBeUndefined();
  });
});
