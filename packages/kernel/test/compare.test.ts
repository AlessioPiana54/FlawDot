import {
  DEFAULT_VIEWPORTS,
  type CaptureOutcome,
  type Category,
  type Finding,
  type FindingState,
  type Run,
} from "@flawdot/core-model";
import { findingId, fingerprint, makeFinding, makeRun, runId } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { compareRuns } from "../src/compare.js";

const HOME = "https://example.com/";
const ABOUT = "https://example.com/about";
const OTHER_HOME = "https://example.com/copy"; // the same template as HOME in these tests

const page = (url: string, templateKey: string) => ({ url, templateKey, templateSize: 1 });
const templateOf = (url: string): string => (url === ABOUT ? "/about" : "/");

const done = (url: string, analyzed: Category[] = ["accessibility"]): CaptureOutcome => ({
  url,
  viewport: "desktop",
  status: "done",
  screenshot: { path: "shots/s.png", width: 1440, height: 900 },
  annotatedPath: null,
  analyzed,
  needsReview: 0,
  analysisFailures: 0,
});

const failed = (url: string): CaptureOutcome => ({
  url,
  viewport: "desktop",
  status: "failed",
  error: { code: "UNREACHABLE", message: "The page cannot be reached.", retryable: true },
});

const runOf = (n: number, captures: CaptureOutcome[], urls = [HOME]): Run =>
  makeRun({
    id: runId(n),
    pages: urls.map((url) => page(url, templateOf(url))),
    viewports: [DEFAULT_VIEWPORTS.desktop],
    captures,
  });

let counter = 0;
/** A problem with a fingerprint chosen by its digit; `n` is its circle number. */
const found = (run: Run, digit: string, n: number | null, overrides: Partial<Finding> = {}) => {
  counter += 1;
  const url = overrides.pageUrl ?? HOME;
  return makeFinding({
    id: findingId(counter),
    runId: run.id,
    pageUrl: url,
    templateKey: templateOf(url),
    fingerprint: fingerprint(digit),
    number: n,
    ...overrides,
  });
};

const ignored = (...digits: string[]): Map<string, FindingState> =>
  new Map(
    digits.map((d) => [
      fingerprint(d),
      { kind: "ignored", reason: "not_a_problem", at: "2026-01-01T00:00:00.000Z" } as const,
    ]),
  );

const compare = (
  previous: { run: Run; findings: Finding[] },
  current: { run: Run; findings: Finding[] },
  states: Map<string, FindingState> = new Map(),
) => compareRuns({ current, previous, states });

const labelsOf = (result: ReturnType<typeof compareRuns>, findings: Finding[]) =>
  findings.map((f) => result.labels.get(f.id));

describe("compareRuns", () => {
  const prevRun = runOf(1, [done(HOME)]);
  const curRun = runOf(2, [done(HOME)]);

  it("calls a problem that is in both runs still open, and one that is only in this run new", () => {
    const before = [found(prevRun, "a", 1)];
    const now = [found(curRun, "a", 1), found(curRun, "b", 2)];
    const result = compare({ run: prevRun, findings: before }, { run: curRun, findings: now });
    expect(labelsOf(result, now)).toEqual(["still_open", "new"]);
    expect(result.counts).toEqual({ new: 1, stillOpen: 1, fixed: 0 });
    expect(result.fixed).toEqual([]);
  });

  it("lists a problem that is gone as fixed, with the finding of the old run", () => {
    const before = [found(prevRun, "a", 1), found(prevRun, "b", 2)];
    const now = [found(curRun, "a", 1)];
    const result = compare({ run: prevRun, findings: before }, { run: curRun, findings: now });
    expect(result.fixed).toEqual([before[1]]);
    expect(result.counts).toEqual({ new: 0, stillOpen: 1, fixed: 1 });
  });

  describe("counts the occurrences of a fingerprint, not only whether it is there", () => {
    it("two before and one now: one still open and one fixed", () => {
      const before = [found(prevRun, "a", 1), found(prevRun, "a", 2)];
      const now = [found(curRun, "a", 1)];
      const result = compare({ run: prevRun, findings: before }, { run: curRun, findings: now });
      expect(labelsOf(result, now)).toEqual(["still_open"]);
      expect(result.fixed).toEqual([before[1]]); // the last of the old ones
      expect(result.counts).toEqual({ new: 0, stillOpen: 1, fixed: 1 });
    });

    it("one before and three now: one still open (the first by number) and two new", () => {
      const before = [found(prevRun, "a", 1)];
      const now = [found(curRun, "a", 3), found(curRun, "a", 1), found(curRun, "a", 2)];
      const result = compare({ run: prevRun, findings: before }, { run: curRun, findings: now });
      expect(labelsOf(result, now)).toEqual(["new", "still_open", "new"]);
      expect(result.counts).toEqual({ new: 2, stillOpen: 1, fixed: 0 });
    });
  });

  it("puts the fixed problems in the order of their old numbers", () => {
    const before = [found(prevRun, "b", 2), found(prevRun, "c", null), found(prevRun, "a", 1)];
    const result = compare({ run: prevRun, findings: before }, { run: curRun, findings: [] });
    expect(result.fixed.map((f) => f.number)).toEqual([1, 2, null]);
  });

  describe("fixed only when the same template, viewport and category was looked at again", () => {
    const before = [found(prevRun, "a", 1)];

    it("a page that failed this time proves nothing", () => {
      const run = runOf(2, [failed(HOME)]);
      const result = compare({ run: prevRun, findings: before }, { run, findings: [] });
      expect(result.fixed).toEqual([]);
      expect(result.counts.fixed).toBe(0);
    });

    it("a page that was not reached this time proves nothing", () => {
      const run = runOf(2, []);
      const result = compare({ run: prevRun, findings: before }, { run, findings: [] });
      expect(result.fixed).toEqual([]);
    });

    it("a category that was not analyzed this time proves nothing (the run had no AI)", () => {
      const run = runOf(2, [done(HOME, ["ui"])]);
      const result = compare({ run: prevRun, findings: before }, { run, findings: [] });
      expect(result.fixed).toEqual([]);
    });

    it("another page of the same template counts, as the fingerprint has no address in it", () => {
      const run = runOf(2, [done(OTHER_HOME)], [OTHER_HOME]);
      const result = compare({ run: prevRun, findings: before }, { run, findings: [] });
      expect(result.fixed).toEqual(before);
    });

    it("another template does not count", () => {
      const run = runOf(2, [done(ABOUT)], [ABOUT]);
      const result = compare({ run: prevRun, findings: before }, { run, findings: [] });
      expect(result.fixed).toEqual([]);
    });
  });

  describe("a problem on a page that the earlier run did not look at has nothing to be compared with", () => {
    it("is neither new nor still open", () => {
      const earlier = runOf(1, [failed(HOME)]);
      const now = [found(curRun, "a", 1)];
      const result = compare({ run: earlier, findings: [] }, { run: curRun, findings: now });
      expect(labelsOf(result, now)).toEqual([undefined]);
      expect(result.counts).toEqual({ new: 0, stillOpen: 0, fixed: 0 });
    });

    it("also when that run was saved before the outcomes were kept", () => {
      const old = makeRun({ id: runId(1), pages: [page(HOME, "/")] });
      const now = [found(curRun, "a", 1)];
      const result = compare({ run: old, findings: [] }, { run: curRun, findings: now });
      expect(labelsOf(result, now)).toEqual([undefined]);
    });
  });

  it("leaves out an ignored problem on both sides: no label, and never fixed", () => {
    const before = [found(prevRun, "a", null), found(prevRun, "b", 1)];
    const now = [found(curRun, "a", null)];
    const result = compare(
      { run: prevRun, findings: before },
      { run: curRun, findings: now },
      ignored("a", "b"),
    );
    expect(labelsOf(result, now)).toEqual([undefined]);
    expect(result.fixed).toEqual([]);
    expect(result.counts).toEqual({ new: 0, stillOpen: 0, fixed: 0 });
  });

  it("keeps the template apart: the same rule on two pages is two problems", () => {
    const run1 = runOf(1, [done(HOME), done(ABOUT)], [HOME, ABOUT]);
    const run2 = runOf(2, [done(HOME), done(ABOUT)], [HOME, ABOUT]);
    const onHome = found(run1, "a", 1);
    const onAbout = found(run1, "b", 1, { pageUrl: ABOUT });
    const result = compare(
      { run: run1, findings: [onHome, onAbout] },
      { run: run2, findings: [found(run2, "a", 1)] },
    );
    expect(result.fixed).toEqual([onAbout]);
  });
});
