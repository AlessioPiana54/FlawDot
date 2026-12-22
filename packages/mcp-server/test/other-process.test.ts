import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReportData } from "@flawdot/core-model";
import { runId } from "@flawdot/test-support";
import { connect, textOf, type ConnectOptions, type Connected } from "./support/connect.js";
import { failedPage, makeReport } from "./support/report.js";

// A run that is saved as running and is not of this session: another FlawDot process makes it, or the process that did
// is gone. The kernel says which (`run.liveness`); the tools stop the first with a request and close the second.
let current: Connected | undefined;
const start = async (options: ConnectOptions = {}): Promise<Connected> => {
  current = await connect({}, options);
  return current;
};
afterEach(async () => {
  vi.useRealTimers();
  await current?.close();
  current = undefined;
});

const OLD = runId(7);
const saved = (
  status: "running" | "cancelled",
  liveness?: "alive" | "orphaned",
  pages = [failedPage("desktop")],
): ReportData => {
  const report = makeReport(pages);
  return {
    ...report,
    run: { ...report.run, id: OLD, status, ...(liveness === undefined ? {} : { liveness }) },
  };
};
const next = (c: Connected) =>
  c.client.callTool({ name: "flawdot_next", arguments: { runId: OLD } });
const cancel = (c: Connected) =>
  c.client.callTool({ name: "flawdot_cancel", arguments: { runId: OLD } });

describe("flawdot_next, for a run of another process", () => {
  it("says that another FlawDot process is making it, and does not wait", async () => {
    const c = await start({ kernel: { report: () => Promise.resolve(saved("running", "alive")) } });
    const text = textOf(await next(c));
    expect(text).toContain("going on in another FlawDot process");
    expect(text).toContain("flawdot_cancel");
    expect(text).not.toContain("not finished here");
  });

  it("says that nobody is making it when its process is gone, and what closes it", async () => {
    const c = await start({
      kernel: { report: () => Promise.resolve(saved("running", "orphaned")) },
    });
    const text = textOf(await next(c));
    expect(text).toContain("nobody is making it");
    expect(text).toContain("flawdot_cancel");
  });
});

describe("flawdot_cancel, for a run of another process", () => {
  it("closes a run whose process is gone, and says what was kept", async () => {
    const reports = [saved("running", "orphaned"), saved("cancelled")];
    const cancelRun = vi.fn(() => Promise.resolve("closed" as const));
    const c = await start({
      kernel: { report: () => Promise.resolve(reports.shift() ?? saved("cancelled")), cancelRun },
    });

    const text = textOf(await cancel(c));

    expect(cancelRun).toHaveBeenCalledWith(OLD);
    expect(text).toContain("Analysis closed");
    expect(text).toContain("saved as cancelled");
    expect(text).toContain("Kept: 0 of 1 capture");
  });

  it("writes the request for a run that another process makes, and tells when that process stopped", async () => {
    const reports = [saved("running", "alive"), saved("running", "alive"), saved("cancelled")];
    const cancelRun = vi.fn(() => Promise.resolve("requested" as const));
    const c = await start({
      kernel: { report: () => Promise.resolve(reports.shift() ?? saved("cancelled")), cancelRun },
    });

    const text = textOf(await cancel(c));

    expect(cancelRun).toHaveBeenCalledOnce();
    expect(text).toContain("Analysis stopped");
    expect(text).toContain("Kept:");
  });

  it("tells that the request is written when the other process has not stopped in a few seconds", async () => {
    vi.useFakeTimers();
    const cancelRun = vi.fn(() => Promise.resolve("requested" as const));
    const c = await start({
      kernel: { report: () => Promise.resolve(saved("running", "alive")), cancelRun },
    });

    const pending = cancel(c);
    await vi.advanceTimersByTimeAsync(5_000);
    const text = textOf(await pending);

    expect(text).toContain("A request to stop run");
    expect(text).toContain("looks for the request every second");
  });

  it("says that a run that ended while it was asked is already over", async () => {
    const cancelRun = vi.fn(() => Promise.resolve("finished" as const));
    const c = await start({
      kernel: { report: () => Promise.resolve(saved("running", "alive")), cancelRun },
    });
    expect(textOf(await cancel(c))).toContain("already over");
  });

  it("does not ask the kernel to stop a run that is over", async () => {
    const cancelRun = vi.fn(() => Promise.resolve("finished" as const));
    const c = await start({
      kernel: { report: () => Promise.resolve(saved("cancelled")), cancelRun },
    });
    expect(textOf(await cancel(c))).toContain("already over");
    expect(cancelRun).not.toHaveBeenCalled();
  });
});
