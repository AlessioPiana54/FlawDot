import type { Clock, RunId } from "@flawdot/core-model";
import { isOrphan, type Liveness } from "./liveness.js";
import { foldOutcomes, type RunRepositories } from "./run.js";

/**
 * What `cancelRun` did:
 * - `cancelling`: the run is made by this process, and it was told to stop (it ends as cancelled, with what it captured);
 * - `requested`: another process is making it and says that it is alive: a request to stop was written, and that
 *   process sees it within a second or two;
 * - `closed`: its process is gone (no beat for a while): it was ended as cancelled, with the captures that were done;
 * - `finished`: it was already over, or ended while this was asking.
 */
export type CancelRunOutcome = "cancelling" | "requested" | "closed" | "finished";

export interface CancelRunDeps {
  readonly repos: Pick<RunRepositories, "runs" | "findings">;
  readonly clock: Clock;
  readonly liveness: Liveness;
  /** The way to stop a run that this process is making, or nothing when it is not made here. */
  readonly stopHere: (runId: RunId) => (() => void) | undefined;
}

/**
 * Stops a run, wherever its process is. A run that does not exist is INVALID_INPUT.
 *
 * A run whose process is gone is ended here, as cancelled, with the captures that the process wrote while it lived
 * (`Run.captures` of each beat): the findings of a pair that has no outcome (the process died in the middle of it) are
 * taken away, so that the report does not count what the run never finished. The closing is a "save only if still
 * going": if the process of the run was only slow and ends the run at the same moment, its end stands.
 */
export async function cancelRun(deps: CancelRunDeps, runId: RunId): Promise<CancelRunOutcome> {
  const { repos, clock } = deps;
  const run = await repos.runs.get(runId);
  if (run.status !== "running") return "finished";

  const stop = deps.stopHere(runId);
  if (stop !== undefined) {
    stop();
    return "cancelling";
  }

  const now = clock.now();
  if (!isOrphan(run, now, deps.liveness.orphanAfterMs)) {
    return (await repos.runs.requestCancel(runId)) ? "requested" : "finished";
  }

  const outcomes = run.captures ?? [];
  const closed = foldOutcomes(
    run,
    outcomes,
    run.promptVersions ?? {},
    { interrupted: true, incomplete: false },
    now,
  );
  if (!(await repos.runs.saveIfRunning(closed))) return "finished";

  const have = new Set(outcomes.map((outcome) => `${outcome.viewport} ${outcome.url}`));
  for (const target of run.pages) {
    for (const viewport of run.viewports) {
      if (!have.has(`${viewport.name} ${target.url}`)) {
        await repos.findings.deleteByCapture(runId, target.url, viewport.name);
      }
    }
  }
  return "closed";
}
