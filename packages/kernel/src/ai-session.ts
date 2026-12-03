import {
  FlawDotError,
  isFlawDotError,
  type AbortSignalLike,
  type AiAnalysisRequest,
  type AiFulfillment,
  type AiFulfiller,
  type FlawDotErrorShape,
} from "@flawdot/core-model";
import { createLimiter } from "./limiter.js";

/** How many requests are with the fulfiller at the same time in a run (SPEC-kernel). */
export const AI_MAX_CONCURRENT = 4;

/**
 * What a run shares for the AI: one fulfiller, one limit on the requests, and what is known of the key. It is made for
 * each run and never kept between runs, so a refused key stops the run that found it and no other.
 */
export interface AiSession {
  /** False when nobody answers (`none`): the AI step does not run, and sends no `phase: "ai"`. */
  readonly enabled: boolean;
  /**
   * Asks the fulfiller, when there is a place for the request. It rejects with a `FlawDotError`. After a refused key
   * (`AI_AUTH`) every request that has not started yet rejects with that error, and nobody is called.
   *
   * The limit is outside `fulfill` on purpose: the 10 minutes of the MCP fulfiller start when a request is in the
   * queue of Claude Code, not while it waits for a place here.
   */
  ask(request: AiAnalysisRequest, signal: AbortSignalLike): Promise<AiFulfillment | "not_analyzed">;
  /**
   * Gives the right to tell a refused key to the first caller of the run, and to nobody after it. It is called at the
   * moment the event goes out, never earlier: if the page is lost before that (the save fails), the right is still there
   * for the next page. It does not wait for anything, so two pages that are done together cannot both get it.
   */
  claimAuthReport(): boolean;
}

export function createAiSession(
  fulfiller: AiFulfiller,
  maxConcurrent: number = AI_MAX_CONCURRENT,
): AiSession {
  const limit = createLimiter(maxConcurrent);
  let refused: FlawDotErrorShape | undefined;
  let refusalTold = false;

  return {
    enabled: fulfiller.mode !== "none",
    ask: (request, signal) =>
      limit(async () => {
        if (signal.aborted) throw new FlawDotError("CANCELLED", "The analysis was cancelled.");
        if (refused !== undefined) {
          throw new FlawDotError(refused.code, refused.message, { retryable: refused.retryable });
        }
        try {
          return await fulfiller.fulfill(request, signal);
        } catch (error) {
          if (isFlawDotError(error) && error.code === "AI_AUTH") refused ??= error.toShape();
          throw error;
        }
      }),
    claimAuthReport() {
      const first = !refusalTold;
      refusalTold = true;
      return first;
    },
  };
}
