import type { AiAnalyzer } from "@flawdot/core-model";
import { buildRequests } from "./build-requests.js";
import { mergeTileDrafts } from "./merge-tiles.js";
import { ruleKeySet, type PromptPack } from "./pack.js";

/**
 * An AI analyzer is its pack and nothing else: the three of them (visual, usability, conversion) are the same code
 * with a different text. It never asks the AI itself; the kernel hands its requests to a fulfiller (ADR-0001).
 */
export function createAiAnalyzer(pack: PromptPack): AiAnalyzer {
  return {
    kind: "ai",
    id: pack.id,
    category: pack.category,
    ruleKeys: ruleKeySet(pack),
    buildRequests: (capture, language) => buildRequests(pack, capture, language),
    mergeTileDrafts,
  };
}
