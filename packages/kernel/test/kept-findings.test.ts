import { describe, expect, it } from "vitest";
import type { CaptureOutcome } from "@flawdot/core-model";
import { makeFinding, makeRun } from "@flawdot/test-support";
import { keptFindings } from "../src/kept-findings.js";
import { URL_A, URL_B, target } from "./support/fakes.js";

const A = URL_A;
const B = URL_B;
const pages = [target(URL_A), target(URL_B)];
const done = (url: string): CaptureOutcome => ({
  url,
  viewport: "desktop",
  status: "done",
  screenshot: { path: "s.png", width: 100, height: 100 },
  annotatedPath: null,
  analyzed: [],
  needsReview: 0,
  analysisFailures: 0,
});
const failed = (url: string): CaptureOutcome => ({
  url,
  viewport: "desktop",
  status: "failed",
  error: { code: "TIMEOUT", message: "No answer", retryable: true },
});

describe("keptFindings: the findings of the captures that a run really made", () => {
  const onA = makeFinding({ pageUrl: A, viewport: "desktop" });
  const onB = makeFinding({ pageUrl: B, viewport: "desktop" });
  const onAMobile = makeFinding({ pageUrl: A, viewport: "mobile" });

  it("keeps only the pairs that are done in a run that is over", () => {
    const run = makeRun({ status: "cancelled", pages, captures: [done(A), failed(B)] });
    expect(keptFindings(run, [onA, onB, onAMobile])).toEqual([onA]);
  });

  it("keeps them all while the run is going: its outcomes are not all in yet", () => {
    const run = makeRun({ status: "running", finishedAt: null, pages, captures: [done(A)] });
    expect(keptFindings(run, [onA, onB])).toEqual([onA, onB]);
  });

  it("keeps them all for a run that has no list of outcomes (an older run)", () => {
    const run = makeRun({ status: "completed" });
    expect(keptFindings(run, [onA, onB])).toEqual([onA, onB]);
  });
});
