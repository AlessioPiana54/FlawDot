import { FlawDotError, type AiAnalyzerId } from "@flawdot/core-model";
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
