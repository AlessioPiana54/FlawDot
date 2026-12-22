import {
  FlawDotError,
  parseOrThrow,
  projectIdSchema,
  type ProjectId,
  type RunSummary,
} from "@flawdot/core-model";
import { keptFindings } from "./kept-findings.js";
import { buildReport, summarize } from "./report.js";
import type { RunRepositories } from "./run.js";

export const DEFAULT_HISTORY_LIMIT = 30;

/**
 * The summary of each finished run of a project, the newest first. The scores are built now, from the saved findings and
 * the weights in force, so a change of the weights shows in the old runs without analyzing anything again. A run that is
 * still going has no summary and is left out. The comparison is not made here: it costs a read of the run before, and a
 * list has no use for it.
 */
export async function loadHistory(
  repos: Pick<RunRepositories, "runs" | "findings" | "settings">,
  candidate: ProjectId,
  options: { readonly limit?: number } = {},
): Promise<RunSummary[]> {
  const projectId = parseOrThrow(projectIdSchema, candidate, { what: "project id" });
  const limit = options.limit ?? DEFAULT_HISTORY_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new FlawDotError(
      "INVALID_INPUT",
      "The limit of the history must be a whole number above zero.",
    );
  }
  const runs = (await repos.runs.list(projectId))
    .filter((run) => run.status !== "running")
    .slice(0, limit);
  const [states, settings] = await Promise.all([
    repos.findings.states(projectId),
    repos.settings.get(),
  ]);
  return Promise.all(
    runs.map(async (run) =>
      summarize(
        buildReport({
          run,
          findings: keptFindings(run, await repos.findings.byRun(run.id)),
          states,
          weights: settings.weights,
        }),
      ),
    ),
  );
}
