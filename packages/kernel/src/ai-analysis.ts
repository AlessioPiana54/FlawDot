import {
  isFlawDotError,
  originOf,
  toDrafts,
  type AbortSignalLike,
  type AiAnalysisRequest,
  type AiAnalyzer,
  type AiFulfillment,
  type Capture,
  type FindingDraft,
  type FlawDotErrorShape,
  type ReportLanguage,
} from "@flawdot/core-model";
import { toErrorShape } from "./errors.js";
import type { AiSession } from "./ai-session.js";

/** What one AI analyzer made of one page. Every way it can end is a value: nothing here throws. */
export type AiAnalyzerResult =
  /** Every tile was answered. The drafts may be none, and that is a page with no problem to report. */
  | { readonly kind: "analyzed"; readonly drafts: FindingDraft[]; readonly promptVersion: string }
  /**
   * Every tile was answered, and every one said that the check does not apply to the page, with no problem: the category
   * has no score, and it is not a gap (see `isNotApplicable`).
   */
  | { readonly kind: "not_applicable"; readonly promptVersion: string }
  /** Nobody answered (or the analyzer asks nothing): the category has no score. */
  | { readonly kind: "not_analyzed" }
  /** `report` is false only for a cancel. Whether a refused key was already told is decided when the page is done. */
  | { readonly kind: "failed"; readonly error: FlawDotErrorShape; readonly report: boolean };

/**
 * The answers of the tiles, in tile order, as the drafts of one page: each answer is checked and made into drafts by the
 * shared `toDrafts`, and the analyzer joins what two overlapping tiles both saw.
 */
export function draftsOfTiles(
  analyzer: AiAnalyzer,
  capture: Capture,
  fulfillments: readonly AiFulfillment[],
): FindingDraft[] {
  const perTile = fulfillments.map(
    (fulfillment) =>
      toDrafts(fulfillment.response, capture, {
        model: fulfillment.model,
        category: analyzer.category,
        allowedRuleKeys: analyzer.ruleKeys,
      }).drafts,
  );
  return analyzer.mergeTileDrafts(perTile);
}

/**
 * Whether the check of an analyzer does not apply to the page. It does not only if EVERY tile said `applicable: false`
 * and no problem is left: a tile that looked at a header with no action says no, and another tile may hold the form, so
 * one tile that is silent or says yes keeps the category. The problem that was seen wins over the flag, which the AI can
 * be led to give by the page: with no problem left the worst that it can do is a category with no score ("n/a"), never
 * a score that is too good. A page that nobody answered is not a page where the check does not apply.
 */
export function isNotApplicable(
  fulfillments: readonly AiFulfillment[],
  drafts: readonly FindingDraft[],
): boolean {
  return (
    fulfillments.length > 0 &&
    drafts.length === 0 &&
    fulfillments.every((fulfillment) => fulfillment.response.applicable === false)
  );
}

/**
 * Asks about every tile of the page for one analyzer. All or nothing, as for the rules: if one tile fails the analyzer
 * has nothing on this page, because a category that saw only part of the page would have a score that is too good. The
 * error that is kept is the one of the first tile, in tile order, so that it does not depend on who answered first.
 * Everything can fail and nothing throws, not even the analyzer that builds the requests or a draft that is not valid.
 */
export async function analyzeWithAi(
  analyzer: AiAnalyzer,
  capture: Capture,
  language: ReportLanguage,
  session: Pick<AiSession, "ask">,
  signal: AbortSignalLike,
  /** The requests, when the caller made them already (to count them); without it the analyzer makes them. */
  prebuilt?: readonly AiAnalysisRequest[],
): Promise<AiAnalyzerResult> {
  const failed = (error: unknown): AiAnalyzerResult => {
    const shape = toErrorShape(
      error,
      `The ${analyzer.id} analyzer failed unexpectedly on ${originOf(capture.page.url)}.`,
    );
    // A cancel is not a failure to tell: the step and the task end because of it.
    return { kind: "failed", error: shape, report: !signal.aborted };
  };

  try {
    const requests = prebuilt ?? analyzer.buildRequests(capture, language);
    const first = requests[0];
    if (first === undefined) return { kind: "not_analyzed" };

    // A tile that times out has already lost the analyzer on this page (all or nothing), and each tile that still waits
    // would wait its own 10 minutes. So the first timeout gives up the other tiles of this page and nothing else: the
    // other pages and analyzers go on, and so does a tile that failed for another reason.
    const siblings = new AbortController();
    const giveUp = (): void => siblings.abort();
    if (signal.aborted) giveUp();
    else signal.addEventListener("abort", giveUp, { once: true });
    let timedOut = false;
    let asked;
    try {
      asked = await Promise.all(
        requests.map((request) =>
          session.ask(request, siblings.signal).then(
            (answer) => ({ ok: true, answer }) as const,
            (error: unknown) => {
              if (isFlawDotError(error) && error.code === "TIMEOUT") {
                timedOut = true;
                giveUp();
              }
              return { ok: false, error } as const;
            },
          ),
        ),
      );
    } finally {
      signal.removeEventListener("abort", giveUp);
    }
    // The tiles that were given up say CANCELLED, which is not what went wrong: the error to keep is the real one.
    const givenUp = (error: unknown): boolean =>
      timedOut && !signal.aborted && isFlawDotError(error) && error.code === "CANCELLED";
    const fulfillments: AiFulfillment[] = [];
    let nobodyAnswered = false;
    for (const one of asked) {
      if (!one.ok && !givenUp(one.error)) return failed(one.error); // the first tile in tile order, whoever failed first
      if (!one.ok) continue;
      if (one.answer === "not_analyzed") nobodyAnswered = true;
      else fulfillments.push(one.answer);
    }
    if (nobodyAnswered) return { kind: "not_analyzed" };
    const drafts = draftsOfTiles(analyzer, capture, fulfillments);
    const promptVersion = first.promptVersion;
    return isNotApplicable(fulfillments, drafts)
      ? { kind: "not_applicable", promptVersion }
      : { kind: "analyzed", drafts, promptVersion };
  } catch (error) {
    return failed(error);
  }
}
