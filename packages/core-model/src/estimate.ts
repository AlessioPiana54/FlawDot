import type { AiMode, AiTier } from "./domain.js";
import { FlawDotError } from "./errors.js";

/**
 * The constants of the estimate of a run, from the prototype (`docs/prototype/index.html`): a capture takes 0.22 minutes
 * (13 seconds, the capture and the AI together, with the captures and the requests running side by side), and the
 * accurate level costs $0.0333 per capture. The economy level costs a twentieth of it: Haiku's prices (0.10 and 0.50 per
 * million tokens) are a twentieth of Sonnet's (2 and 10), on the input and on the output alike. They are a guess to be
 * tuned on real runs; the real cost of a request is `AiProvider.estimate`, which needs the captures that do not exist
 * yet when the user chooses.
 */
export const ESTIMATE = {
  minutesPerCapture: 0.22,
  costPerCaptureUsd: { accurate: 0.0333, economy: 0.0333 / 20 } satisfies Record<AiTier, number>,
} as const;

/** What the screen shows for an option, and what the plan of a run comes to. */
export interface RunEstimate {
  /** Pages times viewports. */
  captures: number;
  /** A whole number, at least 1. */
  minutes: number;
  /** Dollars of Anthropic API cost on the user's key. Null when no API key is used: rules only, or Claude Code. */
  costUsd: number | null;
}

const count = (value: number, what: string): number => {
  if (!Number.isInteger(value) || value < 0) {
    throw new FlawDotError(
      "INVALID_INPUT",
      `The number of ${what} must be a whole number, or zero.`,
    );
  }
  return value;
};

/**
 * The captures, minutes and cost of analyzing `pages` pages in `viewports` viewports. A plan with no viewport counts as
 * one, like the prototype. The cost is not rounded: the screen formats it. Pure, so that discovery (the options the user
 * chooses from) and the kernel (the estimate again when the user adds a page) use the same function.
 */
export function estimateRun(input: {
  readonly pages: number;
  readonly viewports: number;
  readonly ai: AiMode;
}): RunEstimate {
  const captures = count(input.pages, "pages") * Math.max(count(input.viewports, "viewports"), 1);
  return {
    captures,
    minutes: Math.max(1, Math.round(captures * ESTIMATE.minutesPerCapture)),
    costUsd: input.ai.kind === "byok" ? captures * ESTIMATE.costPerCaptureUsd[input.ai.tier] : null,
  };
}
