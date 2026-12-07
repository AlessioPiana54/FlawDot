import { projectId } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import {
  collect,
  elementDraft,
  fakeAnnotator,
  makeKernel,
  makePlan,
  returning,
} from "./support/fakes.js";

const drafts = () => [
  elementDraft(1, "critical"),
  elementDraft(2, "medium"),
  elementDraft(3, "low"),
];

describe("an ignore that was made before the analysis", () => {
  it("is kept by the next analysis of the project: no number, no circle, and the others are 1..N", async () => {
    const first = makeKernel({ analyzers: [returning(drafts())] });
    const firstRun = first.kernel.analyze(makePlan());
    await firstRun.done;
    const [top] = (await first.storage.findings.byRun(firstRun.runId)).filter(
      (finding) => finding.severity === "critical",
    );
    await first.storage.findings.setState(projectId("example.com"), top?.fingerprint ?? "", {
      kind: "ignored",
      reason: "false_positive",
      at: "2026-01-02T00:00:00.000Z",
    });

    const annotator = fakeAnnotator();
    const second = makeKernel({
      over: first,
      analyzers: [returning(drafts())],
      annotator,
    });
    const handle = second.kernel.analyze(makePlan());
    await collect(handle);

    const saved = await second.storage.findings.byRun(handle.runId);
    const bySeverity = Object.fromEntries(saved.map((f) => [f.severity, f.number]));
    expect(bySeverity).toEqual({ critical: null, medium: 1, low: 2 });
    expect(annotator.calls[0]?.findings.map((f) => f.number)).toEqual([1, 2]);
  });
});
