import { afterEach, describe, expect, it, vi } from "vitest";
import { FlawDotError, type ReportData } from "@flawdot/core-model";
import { runId } from "@flawdot/test-support";
import {
  R1,
  connect,
  imagesOf,
  textOf,
  type ConnectOptions,
  type Connected,
} from "./support/connect.js";
import { failedPage, makeReport } from "./support/report.js";

let current: Connected | undefined;
const start = async (options: ConnectOptions = {}): Promise<Connected> => {
  current = await connect({}, options);
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

// A run of an earlier session is not in the registry of this one, but it is saved: its result is in the database.
const OLD = runId(7);
const savedRun = (status: "completed" | "partial" | "cancelled" | "running"): ReportData => {
  const report = makeReport();
  return { ...report, run: { ...report.run, id: OLD, status } };
};
const next = (c: Connected, id: string = OLD) =>
  c.client.callTool({ name: "flawdot_next", arguments: { runId: id } });
const cancel = (c: Connected, id: string = OLD) =>
  c.client.callTool({ name: "flawdot_cancel", arguments: { runId: id } });

describe("flawdot_next, for a run of an earlier session", () => {
  it("gives its saved result, with the picture, as for a run of this session", async () => {
    const report = vi.fn(() => Promise.resolve(savedRun("completed")));
    const c = await start({ kernel: { report } });

    const result = await next(c);

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("FlawDot analysis completed");
    expect(textOf(result)).toContain(OLD);
    expect(imagesOf(result)).toHaveLength(1);
    expect(report).toHaveBeenCalledWith(OLD);
  });

  it("says that a run saved as still running is not going here, and does not wait for it", async () => {
    const c = await start({ kernel: { report: () => Promise.resolve(savedRun("running")) } });

    const result = await next(c);

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("not finished here");
    expect(text).not.toContain("still running");
  });

  it("does not call it a failure when a run saved as running has no capture done yet", async () => {
    const report = { ...makeReport([failedPage("desktop")]) };
    const c = await start({
      kernel: {
        report: () =>
          Promise.resolve({ ...report, run: { ...report.run, id: OLD, status: "running" } }),
      },
    });

    const result = await next(c);

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("not finished here");
  });

  it("says it does not know an id that is not saved either", async () => {
    const c = await start({
      kernel: {
        report: () => Promise.reject(new FlawDotError("INVALID_INPUT", "Run not found.")),
      },
    });

    const result = await next(c);

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Unknown run id");
  });

  it("does not take a report of another run for the one that was asked", async () => {
    const c = await start({ kernel: { report: () => Promise.resolve(makeReport()) } });

    const result = await next(c, runId(8));

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Unknown run id");
  });

  it("still follows a run of this session with the registry, not with the saved report", async () => {
    const report = vi.fn(() => Promise.resolve(makeReport()));
    const c = await start({ kernel: { report } });
    await c.client.callTool({
      name: "flawdot_analyze",
      arguments: { url: "http://localhost:3000/" },
    });

    const result = await next(c, R1);

    expect(textOf(result)).toContain("still running");
    expect(report).not.toHaveBeenCalled();
  });
});

describe("flawdot_cancel, for a run of an earlier session", () => {
  it("says that a finished run is over, and where its result is", async () => {
    const c = await start({ kernel: { report: () => Promise.resolve(savedRun("completed")) } });

    const result = await cancel(c);

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("already over");
    expect(textOf(result)).toContain("flawdot_next");
  });

  it("says that a run saved as still running cannot be stopped from here, and why", async () => {
    const c = await start({ kernel: { report: () => Promise.resolve(savedRun("running")) } });

    const result = await cancel(c);

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("not going in this server");
    expect(text).toContain("cannot stop");
  });

  it("says it does not know an id that is not saved", async () => {
    const c = await start({
      kernel: {
        report: () => Promise.reject(new FlawDotError("INVALID_INPUT", "Run not found.")),
      },
    });

    const result = await cancel(c);

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Unknown run id");
  });
});
