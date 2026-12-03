import { FlawDotError, type AiAnalyzer, type AiAnalyzerId } from "@flawdot/core-model";
import { createAiAnalyzer } from "./create-ai-analyzer.js";
import type { PromptPack } from "./pack.js";
import { GENERATED_PACKS, type GeneratedPack } from "./pack.generated.js";

/** The pack of an analyzer. It is always there for a shipped analyzer; the test of the generated file sees to that. */
export function packById(
  id: AiAnalyzerId,
  packs: readonly GeneratedPack[] = GENERATED_PACKS,
): PromptPack {
  const found = packs.find((entry) => entry.pack.id === id);
  if (found === undefined) {
    throw new FlawDotError("INTERNAL", `There is no prompt pack for the analyzer "${id}".`);
  }
  return found.pack;
}

/** Looks at the layout, the type, the color and the images of the page, as a designer would. */
export const uiVisualAnalyzer = createAiAnalyzer(packById("ui-visual"));

/** Looks for the places where a person would hesitate, get lost or make a mistake while using the page. */
export const uxUsabilityAnalyzer = createAiAnalyzer(packById("ux-usability"));

/** Looks at whether the page leads a visitor to what it is for: the offer, the action, the trust, the friction. */
export const conversionAnalyzer = createAiAnalyzer(packById("conversion"));

/** The three, in the order of the report: the look, the use, the goal. */
export const aiAnalyzers: readonly AiAnalyzer[] = [
  uiVisualAnalyzer,
  uxUsabilityAnalyzer,
  conversionAnalyzer,
];
