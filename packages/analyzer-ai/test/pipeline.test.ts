import { findingDraftSchema } from "@flawdot/core-model";
import { sampleTiledCapture } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { uiVisualAnalyzer } from "../src/analyzers.js";
import { finding, runAnalyzer } from "./support/run-analyzer.js";

// An analyzer, a fake provider and the merge, together. The three analyzers are the same code with another pack, so the
// way is tried with one of them; what is different between them is in `analyzers.test.ts`.
const ANSWERS: Record<number, unknown[]> = {
  0: [
    finding({ mark: 2, ruleKey: " Weak-Visual-Hierarchy ", confidence: 0.6, title: "first sight" }),
    finding({ mark: 1, ruleKey: "made-up-rule", confidence: 0.8, title: "unlisted rule" }),
    finding({ mark: 99, confidence: 0.9, title: "there is no such element" }),
    finding({ mark: 1, ruleKey: "crowded-layout", confidence: 0.2, title: "too unsure" }),
  ],
  1: [
    finding({ mark: 2, confidence: 0.9, title: "second sight" }),
    finding({ mark: null, ruleKey: "crowded-layout", confidence: 0.7, title: "the whole page" }),
  ],
};

describe("an analyzer, a fake provider and the merge, together", () => {
  const drafts = () => runAnalyzer(uiVisualAnalyzer, sampleTiledCapture(), ANSWERS);

  it("asks one question for each tile, and the provider has an answer written for each of them", async () => {
    expect(uiVisualAnalyzer.buildRequests(sampleTiledCapture(), "en")).toHaveLength(2);
    await expect(drafts()).resolves.toHaveLength(3);
  });

  it("keeps the problems on elements that exist with enough confidence, and drops the rest", async () => {
    const result = await drafts();
    const marks = new Set(sampleTiledCapture().elements.map((element) => Number(element.mark)));

    for (const one of result) {
      expect(findingDraftSchema.safeParse(one).success).toBe(true);
      if (one.location.kind === "element") expect(marks.has(Number(one.location.mark))).toBe(true);
      if (one.source.kind === "ai") expect(one.source.confidence).toBeGreaterThanOrEqual(0.3);
    }
    const titles = result.map((one) => one.title);
    expect(titles).not.toContain("there is no such element");
    expect(titles).not.toContain("too unsure");
  });

  it("makes one problem of what two overlapping tiles both saw, keeping the surer one in its first place", async () => {
    const result = await drafts();

    expect(result.map((one) => one.title)).toEqual([
      "second sight",
      "unlisted rule",
      "the whole page",
    ]);
  });

  it("normalizes the key of a rule and turns an unlisted one into other:<slug>", async () => {
    const result = await drafts();

    expect(result.map((one) => one.ruleKey)).toEqual([
      "weak-visual-hierarchy",
      "other:made-up-rule",
      "crowded-layout",
    ]);
  });

  it("puts a problem of the whole page on the page, with no element", async () => {
    const page = (await drafts()).find((one) => one.title === "the whole page");

    expect(page?.location).toEqual({ kind: "page" });
  });
});
