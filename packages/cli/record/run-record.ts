import { recordFixtures, type RecordResult } from "@flawdot/ai-provider";
import type {
  AbortSignalLike,
  AiAnalysisRequest,
  AiProvider,
  AiTier,
  CostEstimate,
} from "@flawdot/core-model";

export interface RecordRun {
  readonly requests: readonly AiAnalysisRequest[];
  readonly provider: AiProvider;
  readonly tier: AiTier;
  /** The folder where the answers are saved, one `<hash>.json` for each request. */
  readonly outDir: string;
  /** Spending is only done when this is true. Without it the run says what it would cost and stops. */
  readonly confirm: boolean;
  readonly log: (line: string) => void;
  readonly signal: AbortSignalLike;
}

export interface RecordOutcome {
  readonly spent: boolean;
  readonly estimate: CostEstimate;
  readonly result?: RecordResult;
}

const dollars = (usd: number): string => (usd < 0.01 ? "less than $0.01" : `~$${usd.toFixed(2)}`);

/**
 * Records the answers of the real model for some requests, so that the tests can replay them for free. The estimate is made
 * first (counting tokens costs nothing) and said; the model is only asked with `confirm`. A request that already has a
 * saved answer is skipped, and costs nothing.
 */
export async function runRecording(run: RecordRun): Promise<RecordOutcome> {
  const estimate = await run.provider.estimate(run.requests, run.tier);
  run.log(
    `${String(run.requests.length)} requests for the ${run.tier} level: about ${String(estimate.inputTokens)} tokens in, ` +
      `${String(estimate.outputTokens)} out, ${dollars(estimate.usd)} of Anthropic API cost.`,
  );
  if (!run.confirm) {
    run.log("Dry run: nothing was spent. Set FLAWDOT_RECORD_CONFIRM=yes to record the answers.");
    return { spent: false, estimate };
  }
  const result = await recordFixtures({
    provider: run.provider,
    tier: run.tier,
    requests: run.requests,
    outDir: run.outDir,
    confirmSpend: true,
    signal: run.signal,
  });
  run.log(
    `Saved ${String(result.written.length)} answers in ${run.outDir}; ${String(result.skipped)} were already there.`,
  );
  return { spent: true, estimate, result };
}
