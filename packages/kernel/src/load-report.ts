import type { ReportData, Run, RunId } from "@flawdot/core-model";
import { keptFindings } from "./kept-findings.js";
import { isOrphan } from "./liveness.js";
import type { RunFindings } from "./compare.js";
import { buildReport } from "./report.js";
import type { RunRepositories } from "./run.js";

type ReportRepos = Pick<RunRepositories, "runs" | "findings" | "settings">;

/**
 * The last completed run of the project before this one, with its findings. A run that is still going is not compared:
 * it has not looked at every page, so everything it has not reached would look fixed.
 */
async function earlierRun(repos: ReportRepos, run: Run): Promise<RunFindings | undefined> {
  if (run.status === "running") return undefined;
  const previous = await repos.runs.latestCompleted(run.projectId, run.id);
  if (previous === null) return undefined;
  return {
    run: previous,
    findings: keptFindings(previous, await repos.findings.byRun(previous.id)),
  };
}

/**
 * Reads what is saved and builds the report with the weights of this moment, and the comparison with the last completed
 * run. It is called for a report and for the summary at the end of a run, so the two cannot disagree; the summary has
 * no use for the comparison, so it asks for the report without it.
 */
export async function loadReport(
  repos: ReportRepos,
  runId: RunId,
  options: {
    readonly compare?: boolean;
    /** With it, a run that is going says whether its process is alive. The summary at the end of a run has no use for it. */
    readonly liveness?: { readonly now: Date; readonly orphanAfterMs: number };
  } = {},
): Promise<ReportData> {
  const { compare = true } = options;
  const run = await repos.runs.get(runId);
  const [findings, states, settings, previous] = await Promise.all([
    repos.findings.byRun(runId).then((all) => keptFindings(run, all)),
    repos.findings.states(run.projectId),
    repos.settings.get(),
    compare ? earlierRun(repos, run) : undefined,
  ]);
  const liveness =
    options.liveness === undefined || run.status !== "running"
      ? undefined
      : isOrphan(run, options.liveness.now, options.liveness.orphanAfterMs)
        ? "orphaned"
        : "alive";
  return buildReport({
    run,
    findings,
    states,
    weights: settings.weights,
    previous,
    ...(liveness === undefined ? {} : { liveness }),
  });
}
