import {
  originOf,
  toDrafts,
  type AbortSignalLike,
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
  /** Nobody answered (or the analyzer asks nothing): the category has no score. */
  | { readonly kind: "not_analyzed" }
  /** `report` says whether the failure is to be told (a refused key is told once for the run). */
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
 * Asks about every tile of the page for one analyzer. All or nothing, as for the rules: if one tile fails the analyzer
 * has nothing on this page, because a category that saw only part of the page would have a score that is too good. The
 * error that is kept is the one of the first tile, in tile order, so that it does not depend on who answered first.
 * Everything can fail and nothing throws, not even the analyzer that builds the requests or a draft that is not valid.
 */
export async function analyzeWithAi(
  analyzer: AiAnalyzer,
  capture: Capture,
  language: ReportLanguage,
  session: Pick<AiSession, "ask" | "shouldReport">,
  signal: AbortSignalLike,
): Promise<AiAnalyzerResult> {
  const failed = (error: unknown): AiAnalyzerResult => {
    const shape = toErrorShape(
      error,
      `The ${analyzer.id} analyzer failed unexpectedly on ${originOf(capture.page.url)}.`,
    );
    // A cancel is not a failure to tell: the step and the task end because of it.
    return { kind: "failed", error: shape, report: !signal.aborted && session.shouldReport(shape) };
  };

  try {
    const requests = analyzer.buildRequests(capture, language);
    const first = requests[0];
    if (first === undefined) return { kind: "not_analyzed" };

    const asked = await Promise.all(
      requests.map((request) =>
        session.ask(request, signal).then(
          (answer) => ({ ok: true, answer }) as const,
          (error: unknown) => ({ ok: false, error }) as const,
        ),
      ),
    );
    const fulfillments: AiFulfillment[] = [];
    let nobodyAnswered = false;
    for (const one of asked) {
      if (!one.ok) return failed(one.error); // the first tile in tile order, whoever failed first
      if (one.answer === "not_analyzed") nobodyAnswered = true;
      else fulfillments.push(one.answer);
    }
    if (nobodyAnswered) return { kind: "not_analyzed" };
    return {
      kind: "analyzed",
      drafts: draftsOfTiles(analyzer, capture, fulfillments),
      promptVersion: first.promptVersion,
    };
  } catch (error) {
    return failed(error);
  }
}
