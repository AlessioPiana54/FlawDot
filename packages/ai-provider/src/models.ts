import type { AiModel, AiTier } from "@flawdot/core-model";

/** The model that answers for each level of the estimate: "Accurate" is Sonnet 5.5, "Economy" is Haiku 5.5. */
export const MODEL_OF_TIER = {
  accurate: "claude-sonnet-5-5",
  economy: "claude-haiku-5-5",
} as const satisfies Record<AiTier, Exclude<AiModel, "claude-code">>;

/** Dollars for a million tokens, for a prompt up to 100 000 tokens (a request of FlawDot is far below it). */
const PRICE_USD_PER_MILLION: Readonly<
  Record<(typeof MODEL_OF_TIER)[AiTier], { input: number; output: number }>
> = {
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** What an answer takes at most to say 20 findings: the estimate counts on it, the real number is lower. */
export const ESTIMATED_ANSWER_TOKENS = 800;

/** The dollars that a number of tokens cost in a tier, at the price list above. */
export function costOf(tier: AiTier, inputTokens: number, outputTokens: number): number {
  const price = PRICE_USD_PER_MILLION[MODEL_OF_TIER[tier]];
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
