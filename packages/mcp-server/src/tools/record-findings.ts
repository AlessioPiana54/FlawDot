import {
  MAX_AI_FINDINGS,
  MIN_AI_CONFIDENCE,
  recordFindingsSchema,
  type DroppedFinding,
} from "@flawdot/core-model";
import { errorResult, textResult, type ToolResult } from "../result.js";
import type { RecordOutcome } from "../request-queue.js";
import { defineTool, type ToolDeps } from "../tool.js";

/** What to tell Claude Code when its answer was not taken. Only numbers and fixed words: nothing from a page. */
function refusal(outcome: Exclude<RecordOutcome, { ok: true }>): ToolResult {
  switch (outcome.reason) {
    case "unknown_marks":
      return errorResult(
        `These marks are not in this tile: ${outcome.marks.join(", ")}. The marks in this tile are: ` +
          `${outcome.validMarks.length === 0 ? "none" : outcome.validMarks.join(", ")}. ` +
          "The request is still waiting: call flawdot_record_findings again with the same requestId, using only " +
          "marks of this tile (or null for a problem of the whole page).",
      );
    case "already_recorded":
      return errorResult(
        "This request was already answered. Call flawdot_next for the next task, or for the result.",
      );
    case "expired":
      return errorResult(
        "This request expired: nobody waits for it any more (the time ran out, or the analysis ended). " +
          "Call flawdot_next to see what is going on.",
      );
    case "unknown_request":
      return errorResult(
        "Unknown request: it was never asked, or it is too old. Call flawdot_next to get the task that waits, " +
          "and answer it with its requestId.",
      );
  }
}

/** Why a finding does not count, in fixed words. */
const WHY: Record<DroppedFinding["reason"], string> = {
  low_confidence: `confidence under ${String(MIN_AI_CONFIDENCE)}`,
  duplicate: "the same mark, rule and title as a better finding",
  over_limit: `more than ${String(MAX_AI_FINDINGS)} findings in this tile, and this one is among the least severe or sure`,
  unknown_mark: "the mark is not in this tile",
};

/** The findings that will not be in the report. Only numbers and fixed words: nothing from a page. */
function ignoredNote(ignored: readonly DroppedFinding[] | undefined): string {
  if (ignored === undefined || ignored.length === 0) return "";
  const lines = ignored.map(
    (one) =>
      `finding ${String(one.index + 1)}${one.mark === null ? "" : ` (mark ${String(one.mark)})`}: ${WHY[one.reason]}`,
  );
  return ` ${String(ignored.length)} will not be in the report: ${lines.join("; ")}.`;
}

export function createRecordFindingsTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_record_findings",
    title: "Give the answer for a task of flawdot_next",
    description:
      "Gives FlawDot the problems that you found in the picture of a task that flawdot_next handed out. Pass the " +
      "requestId of the task and the list of problems, each on the number of its circle (mark), or with mark null for a " +
      "problem of the whole page. An empty list is a valid answer: the tile has no problem. If the task says that its " +
      "check may not apply to the page, and it does not apply to what you see, pass applicable false with an empty " +
      "list; leave applicable out otherwise. Call it once for each task, then call flawdot_next again. If it says " +
      "that a mark is not in the tile, fix the list and call it again with the same requestId: the task is still " +
      "waiting.",
    inputSchema: recordFindingsSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    execute(args): Promise<ToolResult> {
      const { requestId, ...response } = args;
      const outcome = deps.inbox.record(requestId, response);
      if (!outcome.ok) return Promise.resolve(refusal(outcome));
      const noun = outcome.recorded === 1 ? "finding" : "findings";
      return Promise.resolve(
        textResult(
          `Recorded ${String(outcome.recorded)} ${noun}.${ignoredNote(outcome.ignored)} Call flawdot_next for the next task, or for the result.`,
        ),
      );
    },
  });
}
