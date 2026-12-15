import { FlawDotError, runIdSchema, type ReportData } from "@flawdot/core-model";
import type { ToolDeps } from "./tool.js";

const unknown = (): FlawDotError =>
  new FlawDotError(
    "INVALID_INPUT",
    "Unknown run id. A run id comes from flawdot_analyze or flawdot_history.",
  );

/**
 * The saved report of a run that is not in the registry of this session: one that an earlier session made, or another
 * FlawDot process. Everything of a run that was started is in the database, so it can be read all the same. An id that is
 * not an id, or that no run has, is "unknown" (the report must be of the run that was asked for, not of another).
 */
export async function savedReport(
  deps: Pick<ToolDeps, "flawdot">,
  runId: string,
): Promise<ReportData> {
  const parsed = runIdSchema.safeParse(runId);
  if (!parsed.success) throw unknown();
  try {
    const report = await deps.flawdot.report(parsed.data);
    if (report.run.id !== parsed.data) throw unknown();
    return report;
  } catch (error) {
    if (error instanceof FlawDotError && error.code === "INVALID_INPUT") throw unknown();
    throw error;
  }
}
