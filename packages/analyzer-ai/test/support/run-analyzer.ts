import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeProvider, createProviderFulfiller, writeFixture } from "@flawdot/ai-provider";
import {
  parseAiResponse,
  toDrafts,
  type AiAnalyzer,
  type Capture,
  type FindingDraft,
} from "@flawdot/core-model";

/** One finding of an answer of the AI, as the JSON of the answer has it. Every field can be replaced. */
export function finding(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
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
  };
}

/**
 * The whole way of one page without Chromium and without a key: the requests of the analyzer, a provider that answers
 * from files written for exactly those requests (`answers` has the findings of each tile, by the number of the tile),
 * the shared `toDrafts`, and the merge of the tiles. The files live in a temporary folder that is removed after.
 */
export async function runAnalyzer(
  analyzer: AiAnalyzer,
  capture: Capture,
  answers: Readonly<Record<number, readonly unknown[]>>,
): Promise<FindingDraft[]> {
  const dir = await mkdtemp(join(tmpdir(), "flawdot-analyzer-ai-"));
  try {
    const requests = analyzer.buildRequests(capture, "en");
    for (const request of requests) {
      const response = parseAiResponse({ findings: answers[request.tile] ?? [] });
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
          category: analyzer.category,
          allowedRuleKeys: analyzer.ruleKeys,
        }).drafts,
      );
    }
    return analyzer.mergeTileDrafts(perTile);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
