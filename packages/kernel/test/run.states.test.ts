import { describe, expect, it } from "vitest";
import type { FindingState } from "@flawdot/core-model";
import { projectId, runId } from "@flawdot/test-support";
import {
  URL_A,
  URL_B,
  elementDraft,
  fakeAnnotator,
  makeKernel,
  makePlan,
  returning,
} from "./support/fakes.js";

const IGNORED: FindingState = {
  kind: "ignored",
  reason: "false_positive",
  at: "2026-01-02T00:00:00.000Z",
};
/** Two pages of one template: a problem found in both is one problem, with one fingerprint. */
const SHOP = [
  { url: URL_A, templateKey: "/shop/:id", templateSize: 2 },
  { url: URL_B, templateKey: "/shop/:id", templateSize: 2 },
];

describe("an ignore made while an analysis is going", () => {
  it("is seen by the pages that come after it: they have no circle for that problem", async () => {
    let storageOf: ReturnType<typeof makeKernel>["storage"] | undefined;
    const annotator = fakeAnnotator({
      onCall: async () => {
        // The user ignores the problem while the first page is being drawn, from the report of another run.
        const [found] = (await storageOf?.findings.byRun(runId(1))) ?? [];
        if (found !== undefined && annotator.calls.length === 1) {
          await storageOf?.findings.setState(projectId("example.com"), found.fingerprint, IGNORED);
        }
      },
    });
    const kernel = makeKernel({ analyzers: [returning([elementDraft(1, "critical")])], annotator });
    storageOf = kernel.storage;

    await kernel.kernel.analyze(makePlan({ pages: SHOP })).done;

    const [first, second] = await kernel.storage.findings.byRun(runId(1));
    expect(first?.number).toBe(1);
    expect(second?.number).toBeNull();
    expect(annotator.calls[0]?.findings.map((f) => f.number)).toEqual([1]);
    expect(annotator.calls[1]?.findings.map((f) => f.number)).toEqual([]);
  });

  it("does not change the pages that were done: only what comes after reads it", async () => {
    const kernel = makeKernel({ analyzers: [returning([elementDraft(1, "critical")])] });

    await kernel.kernel.analyze(makePlan({ pages: SHOP })).done;

    const found = await kernel.storage.findings.byRun(runId(1));
    expect(found.map((f) => f.number)).toEqual([1, 1]);
  });

  it("falls back on the states the run started with when they cannot be read again, and the page is kept", async () => {
    let reads = 0;
    const { kernel, storage } = makeKernel({
      analyzers: [returning([elementDraft(1, "critical")])],
      wrap: (inner) => ({
        ...inner,
        findings: {
          ...inner.findings,
          states: (id) => {
            reads += 1;
            // The first read is the start of the run, the next two are the pages, and the last is the summary.
            return reads === 2 || reads === 3
              ? Promise.reject(new Error("CANARY"))
              : inner.findings.states(id);
          },
        },
      }),
    });

    const summary = await kernel.analyze(makePlan({ pages: SHOP })).done;

    expect(summary.captures).toMatchObject({ total: 2, done: 2, failed: 0 });
    expect(reads).toBeGreaterThan(1);
    expect((await storage.findings.byRun(runId(1))).map((f) => f.number)).toEqual([1, 1]);
  });

  it("still fails the run when the states cannot be read when it starts", async () => {
    const { kernel } = makeKernel({
      wrap: (inner) => ({
        ...inner,
        findings: { ...inner.findings, states: () => Promise.reject(new Error("CANARY")) },
      }),
    });

    await expect(kernel.analyze(makePlan()).done).rejects.toMatchObject({ code: "INTERNAL" });
  });
});
