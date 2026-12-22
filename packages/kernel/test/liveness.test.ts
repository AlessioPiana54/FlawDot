import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CaptureOutcome, Clock, Run } from "@flawdot/core-model";
import { makeRun, runId } from "@flawdot/test-support";
import { DEFAULT_LIVENESS, isOrphan, startMonitor } from "../src/liveness.js";

// The run says that its process is alive every few seconds, and looks every second whether another process asked it to
// stop. The timers are the ones of Vitest: time goes only when the test says so.
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00.000Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

const clock: Clock = { now: () => new Date() };
const failed: CaptureOutcome = {
  url: "https://example.com/",
  viewport: "desktop",
  status: "failed",
  error: { code: "TIMEOUT", message: "The page did not answer", retryable: true },
};

function setup(
  options: {
    heartbeat?: () => Promise<boolean>;
    cancelRequested?: () => Promise<boolean>;
    captures?: () => readonly CaptureOutcome[];
  } = {},
) {
  const beats: { at: string; captures: readonly CaptureOutcome[] | undefined }[] = [];
  const stops: number[] = [];
  const checks = { count: 0 };
  const monitor = startMonitor({
    runs: {
      heartbeat: (_id, at, captures) => {
        beats.push({ at: at.toISOString(), captures });
        return options.heartbeat?.() ?? Promise.resolve(true);
      },
      cancelRequested: () => {
        checks.count += 1;
        return options.cancelRequested?.() ?? Promise.resolve(false);
      },
    },
    runId: runId(1),
    clock,
    liveness: DEFAULT_LIVENESS,
    captures: options.captures ?? (() => []),
    onStop: () => void stops.push(Date.now()),
  });
  return { monitor, beats, stops, checks };
}

describe("the beat of a run", () => {
  it("is written every five seconds, with the time of the clock, and not before", async () => {
    const { monitor, beats } = setup();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(beats).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(beats.map((beat) => beat.at)).toEqual(["2026-01-01T00:00:05.000Z"]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(beats).toHaveLength(3);
    monitor.stop();
  });

  it("carries what the run has captured when there is something new, and only then", async () => {
    let captured: readonly CaptureOutcome[] = [];
    const { monitor, beats } = setup({ captures: () => captured });
    await vi.advanceTimersByTimeAsync(5_000);
    captured = [failed];
    await vi.advanceTimersByTimeAsync(5_000);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(beats.map((beat) => beat.captures)).toEqual([undefined, [failed], undefined]);
    monitor.stop();
  });

  it("stops the run, once, when the repository says that the run is over", async () => {
    const { monitor, beats, stops } = setup({ heartbeat: () => Promise.resolve(false) });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(stops).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(stops).toHaveLength(1);
    expect(beats).toHaveLength(1);
    monitor.stop();
  });

  it("goes on when a beat fails (the database was busy), and says nothing", async () => {
    let calls = 0;
    const { monitor, beats, stops } = setup({
      heartbeat: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error("busy")) : Promise.resolve(true);
      },
    });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(beats).toHaveLength(2);
    expect(stops).toHaveLength(0);
    monitor.stop();
  });

  it("does not start a beat while the one before it is not over", async () => {
    let release: (alive: boolean) => void = () => undefined;
    const { monitor, beats } = setup({
      heartbeat: () => new Promise<boolean>((resolve) => (release = resolve)),
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(beats).toHaveLength(1);
    release(true);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(beats).toHaveLength(2);
    monitor.stop();
  });
});

describe("the request to stop", () => {
  it("is looked for every second, and stops the run once when it is there", async () => {
    let asked = false;
    const { monitor, stops, checks } = setup({ cancelRequested: () => Promise.resolve(asked) });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(checks.count).toBe(3);
    expect(stops).toHaveLength(0);

    asked = true;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(stops).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(stops).toHaveLength(1);
    expect(checks.count).toBe(4);
    monitor.stop();
  });

  it("goes on looking when the repository fails once", async () => {
    let calls = 0;
    const { monitor, stops } = setup({
      cancelRequested: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error("busy")) : Promise.resolve(true);
      },
    });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(stops).toHaveLength(1);
    monitor.stop();
  });
});

describe("the end of the monitor", () => {
  it("leaves no timer and makes no call after it is stopped", async () => {
    const { monitor, beats, checks } = setup();
    await vi.advanceTimersByTimeAsync(5_000);
    const before = { beats: beats.length, checks: checks.count };
    monitor.stop();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect({ beats: beats.length, checks: checks.count }).toEqual(before);
    monitor.stop(); // safe to call again
  });

  it("does not stop the run for an answer that comes after it was stopped", async () => {
    let release: (alive: boolean) => void = () => undefined;
    const { monitor, stops } = setup({
      heartbeat: () => new Promise<boolean>((resolve) => (release = resolve)),
    });
    await vi.advanceTimersByTimeAsync(5_000);
    monitor.stop();
    release(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(stops).toHaveLength(0);
  });

  it("does not keep the process alive", () => {
    const unref = vi.spyOn(globalThis, "setInterval");
    const { monitor } = setup();
    const timers = unref.mock.results.map((result) => result.value as { hasRef?: () => boolean });
    expect(timers.length).toBeGreaterThan(0);
    for (const timer of timers) {
      expect(typeof timer.hasRef).toBe("function");
      expect(timer.hasRef?.()).toBe(false);
    }
    monitor.stop();
  });
});

describe("isOrphan: a run that is going and whose process is gone", () => {
  const running = (overrides: Partial<Run> = {}): Run =>
    makeRun({ status: "running", finishedAt: null, ...overrides });
  const now = new Date("2026-01-01T00:10:00.000Z");
  const beat = (secondsAgo: number): string =>
    new Date(now.getTime() - secondsAgo * 1000).toISOString();

  it("is not one while the beat is not older than 30 seconds", () => {
    expect(isOrphan(running({ heartbeatAt: beat(0) }), now, 30_000)).toBe(false);
    expect(isOrphan(running({ heartbeatAt: beat(30) }), now, 30_000)).toBe(false);
  });

  it("is one when the beat is older than that", () => {
    expect(isOrphan(running({ heartbeatAt: beat(31) }), now, 30_000)).toBe(true);
  });

  it("is one when the run never beat: a run that an older version left going", () => {
    expect(isOrphan(running(), now, 30_000)).toBe(true);
  });

  it("is never one for a run that is over", () => {
    expect(isOrphan(makeRun({ status: "completed" }), now, 30_000)).toBe(false);
    expect(isOrphan(makeRun({ status: "cancelled", heartbeatAt: beat(500) }), now, 30_000)).toBe(
      false,
    );
  });

  it("has the times that were decided", () => {
    expect(DEFAULT_LIVENESS).toEqual({
      heartbeatMs: 5_000,
      stopCheckMs: 1_000,
      orphanAfterMs: 30_000,
    });
  });
});
