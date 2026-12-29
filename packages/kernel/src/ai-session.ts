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
 * How many requests of the AI a page may have, and a run: each tile of each analyzer is one. They keep the questions that
 * Claude Code is asked (every one repeats its instructions) to what a page can take: a desktop page of 4 tiles with 3
 * analyzers is 12 requests and some 55 to 60 thousand tokens. To be tuned with real runs.
 */
export const AI_MAX_TASKS_PER_PAGE = 12;
export const AI_MAX_TASKS_PER_RUN = 60;

export interface AiCaps {
  readonly perPage: number;
  readonly perRun: number;
}
export const DEFAULT_AI_CAPS: AiCaps = {
  perPage: AI_MAX_TASKS_PER_PAGE,
  perRun: AI_MAX_TASKS_PER_RUN,
};

/**
 * What is said when Claude Code did not answer in time and the AI is closed for the rest of the run. The message is the mark
 * of this failure: the step tells it once for the run, however many requests are refused with it.
 */
export const AI_CLOSED_MESSAGE =
  "Claude Code did not answer in time, so the AI is off for the rest of this run: the other pages use the rules only.";

/** What a page gets for one of its analyzers: it may ask, or it is left out because of the cap of the page or of the run. */
export type AiVerdict = "ok" | "page" | "run";

/**
 * What a run shares for the AI: one fulfiller, one limit on the requests, and what is known of the key. It is made for
 * each run and never kept between runs, so a refused key stops the run that found it and no other.
 */
export interface AiSession {
  /** False when nobody answers (`none`) and after the AI was closed for the run: the AI step does not run, and sends no `phase: "ai"`. */
  readonly enabled: boolean;
  /**
   * Asks the fulfiller, when there is a place for the request. It rejects with a `FlawDotError`. After a refused key
   * (`AI_AUTH`) every request that has not started yet rejects with that error, and nobody is called. When the AI is
   * Claude Code and one request times out, the AI is closed for the rest of the run: the requests that wait are dropped,
   * and what comes after is refused with a `TIMEOUT` that says so ({@link AI_CLOSED_MESSAGE}), with nobody called. An
   * answer that was already given is never taken back.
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
  /** The same for any notice that is told once for a run, by its key: the first caller of a key gets it. */
  claimReport(key: string): boolean;
  /** The caps of this run, to say them in the notice of an analyzer that was left out. */
  readonly caps: AiCaps;
  /**
   * Decides, for the analyzers of one page in their order, which may ask: how many requests each would make is `counts`.
   * An analyzer is taken whole or left out, never in part (a category that saw only some tiles would score too well), and
   * a smaller one after a dropped one can still fit. The page cap is checked before the run cap. It does not wait, so two
   * pages that ask together cannot both take what is left.
   */
  reserve(counts: readonly number[]): readonly AiVerdict[];
  /**
   * What the AI has cost so far for one page at one viewport, in US dollars, or `null` when nothing was priced (rules only,
   * or Claude Code, which does not say what it costs). Only an answer that was given counts.
   */
  costOf(url: string, viewport: string): number | null;
}

/** A signal that aborts when either of two does. */
function linked(a: AbortSignalLike, b: AbortSignalLike) {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (a.aborted || b.aborted) controller.abort();
  else {
    a.addEventListener("abort", abort, { once: true });
    b.addEventListener("abort", abort, { once: true });
  }
  return {
    signal: controller.signal,
    dispose(): void {
      a.removeEventListener("abort", abort);
      b.removeEventListener("abort", abort);
    },
  };
}

export function createAiSession(
  fulfiller: AiFulfiller,
  maxConcurrent: number = AI_MAX_CONCURRENT,
  caps: AiCaps = DEFAULT_AI_CAPS,
): AiSession {
  const limit = createLimiter(maxConcurrent);
  let refused: FlawDotErrorShape | undefined;
  let refusalTold = false;
  const told = new Set<string>();
  let runUsed = 0;
  const priced = new Map<string, number>();
  // The AI of Claude Code closes at the first timeout: the answers are one queue that nobody is reading. With the key of
  // the user a timeout is the provider's, and one slow request must not close the AI of the run.
  const closes = fulfiller.mode === "subscription";
  const stop = new AbortController();
  let closed = false;
  const closedError = (): FlawDotError =>
    new FlawDotError("TIMEOUT", AI_CLOSED_MESSAGE, { retryable: true });

  return {
    get enabled(): boolean {
      return fulfiller.mode !== "none" && !closed;
    },
    caps,
    ask: (request, signal) =>
      limit(async () => {
        if (signal.aborted) throw new FlawDotError("CANCELLED", "The analysis was cancelled.");
        if (closed) throw closedError();
        if (refused !== undefined) {
          throw new FlawDotError(refused.code, refused.message, { retryable: refused.retryable });
        }
        const both = linked(signal, stop.signal);
        try {
          const answer = await fulfiller.fulfill(request, both.signal);
          if (answer !== "not_analyzed" && answer.usd !== undefined) {
            const key = `${request.pageUrl}\n${request.viewport}`;
            priced.set(key, (priced.get(key) ?? 0) + answer.usd);
          }
          return answer;
        } catch (error) {
          const code = isFlawDotError(error) ? error.code : undefined;
          const own = !signal.aborted; // a cancel of the user is not the breaker
          if (code === "AI_AUTH") refused ??= (error as FlawDotError).toShape();
          if (closes && own && code === "TIMEOUT") {
            closed = true;
            stop.abort(); // the requests that wait for Claude Code are dropped
          }
          // A request that was dropped by this is not a cancel of the user: what went wrong is that the AI is closed.
          if (closed && own && (code === "CANCELLED" || code === "TIMEOUT")) throw closedError();
          throw error;
        } finally {
          both.dispose();
        }
      }),
    costOf: (url, viewport) => priced.get(`${url}\n${viewport}`) ?? null,
    claimAuthReport() {
      const first = !refusalTold;
      refusalTold = true;
      return first;
    },
    claimReport(key) {
      const first = !told.has(key);
      told.add(key);
      return first;
    },
    reserve(counts) {
      let pageUsed = 0;
      return counts.map((count): AiVerdict => {
        if (count === 0) return "ok";
        if (pageUsed + count > caps.perPage) return "page";
        if (runUsed + count > caps.perRun) return "run";
        pageUsed += count;
        runUsed += count;
        return "ok";
      });
    },
  };
}
