import {
  DEFAULT_VIEWPORTS,
  DEFAULT_WEIGHTS,
  type CaptureOutcome,
  type Finding,
  type Run,
} from "@flawdot/core-model";
import { findingId, fingerprint, makeFinding, makeRun, runId } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { buildReport } from "../src/report.js";
import { collect, elementDraft, makeKernel, makePlan, returning } from "./support/fakes.js";

const HOME = "https://example.com/";

const done: CaptureOutcome = {
  url: HOME,
  viewport: "desktop",
  status: "done",
  screenshot: { path: "shots/s.png", width: 1440, height: 900 },
  annotatedPath: null,
  analyzed: ["accessibility"],
  needsReview: 0,
  analysisFailures: 0,
};

const runOf = (n: number, captures: CaptureOutcome[] = [done]): Run =>
  makeRun({
    id: runId(n),
    startedAt: `2026-01-0${String(n)}T00:00:00.000Z`,
    pages: [{ url: HOME, templateKey: "/", templateSize: 1 }],
    viewports: [DEFAULT_VIEWPORTS.desktop],
    captures,
  });

let counter = 0;
const found = (run: Run, digit: string, number: number | null): Finding => {
  counter += 1;
  return makeFinding({
    id: findingId(counter),
    runId: run.id,
    number,
    fingerprint: fingerprint(digit),
  });
};

const report = (run: Run, findings: Finding[], previous?: { run: Run; findings: Finding[] }) =>
  buildReport({ run, findings, states: new Map(), weights: DEFAULT_WEIGHTS, previous });

describe("buildReport with an earlier run", () => {
  const before = runOf(1);
  const now = runOf(2);

  it("labels each problem, counts them, and says which run it was compared with", () => {
    const old = [found(before, "a", 1), found(before, "b", 2)];
    const current = [found(now, "a", 1), found(now, "c", 2)];

    const result = report(now, current, { run: before, findings: old });

    expect(result.pages[0]?.findings.map((entry) => entry.comparison)).toEqual([
      "still_open",
      "new",
    ]);
    expect(result.comparedWith).toEqual({
      previousRunId: before.id,
      previousStartedAt: before.startedAt,
      new: 1,
      stillOpen: 1,
      fixed: 1,
    });
  });

  it("puts the fixed problems on the first page of their template and viewport, and only there", () => {
    const old = [found(before, "a", 1)];
    const twoPages = makeRun({
      id: runId(2),
      pages: [
        { url: HOME, templateKey: "/", templateSize: 2 },
        { url: "https://example.com/copy", templateKey: "/", templateSize: 2 },
      ],
      viewports: [DEFAULT_VIEWPORTS.desktop],
      captures: [done, { ...done, url: "https://example.com/copy" }],
    });

    const result = report(twoPages, [], { run: before, findings: old });

    expect(result.pages[0]?.fixed).toEqual(old);
    expect(result.pages[1]?.fixed).toBeUndefined();
  });

  it("writes no `fixed` on a page with nothing fixed", () => {
    const result = report(now, [found(now, "a", 1)], {
      run: before,
      findings: [found(before, "a", 1)],
    });
    expect(result.pages[0]).not.toHaveProperty("fixed");
  });

  it("does not compare a problem of a page the earlier run did not look at", () => {
    const failedBefore = runOf(1, [
      {
        url: HOME,
        viewport: "desktop",
        status: "failed",
        error: { code: "UNREACHABLE", message: "The page cannot be reached.", retryable: true },
      },
    ]);
    const result = report(now, [found(now, "a", 1)], { run: failedBefore, findings: [] });
    expect(result.pages[0]?.findings[0]).not.toHaveProperty("comparison");
  });

  it("says how many problems of a page share one fingerprint, only when it is more than one", () => {
    const current = [found(now, "a", 1), found(now, "a", 2), found(now, "b", 3)];
    const result = report(now, current);
    expect(result.pages[0]?.findings.map((entry) => entry.occurrences)).toEqual([2, 2, undefined]);
  });

  it("has no comparison at all when there is no earlier run", () => {
    const result = report(now, [found(now, "a", 1)]);
    expect(result).not.toHaveProperty("comparedWith");
    expect(result.pages[0]?.findings[0]).not.toHaveProperty("comparison");
  });
});

describe("report() of a run that has an earlier completed run of the project", () => {
  it("compares with the last completed run of the project, and the first run has nothing to be compared with", async () => {
    const first = makeKernel({ analyzers: [returning([elementDraft(1, "critical")])] });
    const firstRun = first.kernel.analyze(makePlan());
    await collect(firstRun);

    const second = makeKernel({
      over: first,
      analyzers: [returning([elementDraft(1, "critical"), elementDraft(2, "medium")])],
    });
    const secondRun = second.kernel.analyze(makePlan());
    await collect(secondRun);
    const report2 = await second.kernel.report(secondRun.runId);

    expect(report2.comparedWith?.previousRunId).toBe(firstRun.runId);
    expect(report2.comparedWith).toMatchObject({ new: 1, stillOpen: 1, fixed: 0 });

    const first1 = await second.kernel.report(firstRun.runId);
    expect(first1.comparedWith).toBeUndefined(); // nothing before it
  });

  it("shows a problem that went away as fixed", async () => {
    const first = makeKernel({
      analyzers: [returning([elementDraft(1, "critical"), elementDraft(2, "medium")])],
    });
    const firstRun = first.kernel.analyze(makePlan());
    await collect(firstRun);

    const second = makeKernel({
      over: first,
      analyzers: [returning([elementDraft(1, "critical")])],
    });
    const secondRun = second.kernel.analyze(makePlan());
    await collect(secondRun);

    const result = await second.kernel.report(secondRun.runId);
    expect(result.pages[0]?.fixed).toHaveLength(1);
    expect(result.comparedWith).toMatchObject({ new: 0, stillOpen: 1, fixed: 1 });
  });
});

describe("report with an earlier run: edge cases", () => {
  it("puts the fixed problems on a page that is done, not on one that failed before it", () => {
    const before = runOf(1);
    const old = [found(before, "a", 1)];
    const failedCopy: CaptureOutcome = {
      url: "https://example.com/copy",
      viewport: "desktop",
      status: "failed",
      error: { code: "UNREACHABLE", message: "The page cannot be reached.", retryable: true },
    };
    const now = makeRun({
      id: runId(2),
      pages: [
        { url: "https://example.com/copy", templateKey: "/", templateSize: 2 },
        { url: HOME, templateKey: "/", templateSize: 2 },
      ],
      viewports: [DEFAULT_VIEWPORTS.desktop],
      captures: [failedCopy, done],
    });

    const result = report(now, [], { run: before, findings: old });

    expect(result.pages[0]?.fixed).toBeUndefined();
    expect(result.pages[1]?.fixed).toEqual(old);
  });

  it("does not compare a run that is still going, and does not even read the run before it", async () => {
    const first = makeKernel({ analyzers: [returning([elementDraft(1, "critical")])] });
    await collect(first.kernel.analyze(makePlan()));
    const second = makeKernel({
      over: first,
      analyzers: [returning([elementDraft(1, "critical")])],
    });
    const handle = second.kernel.analyze(makePlan());
    await collect(handle);
    const finished = await second.storage.runs.get(handle.runId);
    await second.storage.runs.save({ ...finished, status: "running", finishedAt: null });

    const result = await second.kernel.report(handle.runId);

    expect(result.comparedWith).toBeUndefined();
  });

  it("does not read the run before for the summary at the end of a run: nothing in it needs it", async () => {
    let reads = 0;
    const made = makeKernel({
      analyzers: [returning([elementDraft(1, "critical")])],
      wrap: (storage) => ({
        ...storage,
        runs: {
          ...storage.runs,
          save: (run) => storage.runs.save(run),
          get: (id) => storage.runs.get(id),
          list: (project) => storage.runs.list(project),
          latestCompleted: (project, before) => {
            reads += 1;
            return storage.runs.latestCompleted(project, before);
          },
        },
      }),
    });

    await made.kernel.analyze(makePlan()).done;

    expect(reads).toBe(0);
  });
});
