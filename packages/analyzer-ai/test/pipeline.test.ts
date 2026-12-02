import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeProvider, createProviderFulfiller, writeFixture } from "@flawdot/ai-provider";
import {
  findingDraftSchema,
  parseAiResponse,
  toDrafts,
  type FindingDraft,
} from "@flawdot/core-model";
import { sampleTiledCapture } from "@flawdot/test-support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { uiVisualAnalyzer } from "../src/ui-visual.js";

// The whole way of one page without Chromium and without a key: the requests of the analyzer, a provider that answers
// from files written for exactly those requests, the shared `toDrafts`, and the merge of the tiles.

const finding = (overrides: Record<string, unknown>): Record<string, unknown> => ({
  mark: 1,
  severity: "medium",
  ruleKey: "weak-visual-hierarchy",
  title: "A title",
  explanation: "Why it matters.",
  fix: "How to fix it.",
  evidence: null,
  principle: { code: null, label: "Visual hierarchy" },
  confidence: 0.7,
  ...overrides,
});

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
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "flawdot-analyzer-ai-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function drafts(capture = sampleTiledCapture()): Promise<FindingDraft[]> {
    const requests = uiVisualAnalyzer.buildRequests(capture, "en");
    for (const request of requests) {
      const response = parseAiResponse({ findings: ANSWERS[request.tile] ?? [] });
      await writeFixture(dir, request, { kind: "answer", response, model: "claude-code" });
    }
    const fulfiller = createProviderFulfiller(createFakeProvider({ fixturesDir: dir }), {
      tier: "accurate",
    });
    const perTile: FindingDraft[][] = [];
    for (const request of requests) {
      const answer = await fulfiller.fulfill(request, new AbortController().signal);
      if (answer === "not_analyzed") throw new Error("the fake provider did not answer");
      perTile.push(
        toDrafts(answer.response, capture, {
          model: answer.model,
          category: uiVisualAnalyzer.category,
          allowedRuleKeys: uiVisualAnalyzer.ruleKeys,
        }).drafts,
      );
    }
    return uiVisualAnalyzer.mergeTileDrafts(perTile);
  }

  it("asks one question for each tile, and the provider has an answer written for each of them", async () => {
    expect(uiVisualAnalyzer.buildRequests(sampleTiledCapture(), "en")).toHaveLength(2);
    await expect(drafts()).resolves.toHaveLength(3);
  });

  it("keeps the problems on elements that exist with enough confidence, and drops the rest", async () => {
    const result = await drafts();
    const capture = sampleTiledCapture();
    const marks = new Set(capture.elements.map((element) => Number(element.mark)));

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
