/** The words for what a run costs, as the product says them: the cost is the one of Anthropic on the key of the user. */
export function costText(costUsd: number | null): string {
  if (costUsd === null) return "Free · rules only, no AI";
  const amount = costUsd < 0.01 ? "less than $0.01" : `~$${costUsd.toFixed(2)}`;
  return `${amount} Anthropic API cost, billed to your key · FlawDot is free`;
}

/** "1 capture", "12 captures". */
export const captureCount = (count: number): string =>
  `${String(count)} ${count === 1 ? "capture" : "captures"}`;

/** The model that answers for each level of the estimate. */
export const MODEL_OF_TIER = {
  accurate: "claude-sonnet-5-5",
  economy: "claude-haiku-5-5",
} as const;
