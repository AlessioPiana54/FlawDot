import {
  CATEGORIES,
  DEFAULT_VIEWPORTS,
  FlawDotError,
  type AbortSignalLike,
  type AnalysisPlan,
  type CaptureOutcome,
  type Clock,
  type FindingRepository,
  type ProjectRepository,
  type Run,
  type RunId,
  type RunRepository,
  type RunStatus,
  type RunSummary,
  type SettingsRepository,
} from "@flawdot/core-model";
import type { AiSession } from "./ai-session.js";
import type { EventChannel } from "./event-channel.js";
import type { Limit } from "./limiter.js";
import { saveEnd, startMonitor, type Liveness, type Monitor } from "./liveness.js";
import { loadReport } from "./load-report.js";
import { summarize } from "./report.js";
import { runPairs } from "./scheduler.js";
import type { RunContext, Step, TaskResult } from "./task.js";

export interface RunRepositories {
  readonly projects: Pick<ProjectRepository, "getOrCreate" | "list">;
  readonly runs: Pick<
    RunRepository,
    | "save"
    | "get"
    | "latestCompleted"
    | "list"
    | "heartbeat"
    | "requestCancel"
    | "cancelRequested"
    | "saveIfRunning"
  >;
  readonly findings: Pick<
    FindingRepository,
    "saveAll" | "byRun" | "states" | "setState" | "deleteByCapture"
  >;
  readonly settings: Pick<SettingsRepository, "get" | "update">;
}

/** A run that is over: it has an end time and one of the three states that a run can end in. */
export type FinishedRun = Run & { readonly status: Exclude<RunStatus, "running"> };

/**
 * The run as it ends. `interrupted` is true when the user cancelled before every task was done: it wins over the rest.
 * A run is `partial` when a capture failed, even if it is the only one. A cancel that comes after the last task ends
 * changes nothing, because nothing was interrupted.
 */
export function foldRun(
  run: Run,
  results: readonly TaskResult[],
  interrupted: boolean,
  now: Date,
): FinishedRun {
  const outcomes: CaptureOutcome[] = results.flatMap((result) =>
    result.kind === "cancelled" ? [] : [result.outcome],
  );
  const promptVersions = Object.assign(
    {},
    ...results.map((result) => (result.kind === "done" ? result.promptVersions : undefined)),
  ) as Record<string, string>;
  return foldOutcomes(run, outcomes, promptVersions, { interrupted, incomplete: false }, now);
}

/**
 * The run as it ends, from the outcomes of its captures (in the order of the plan) and the prompt versions of its AI.
 * `interrupted`: the user cancelled before every task was done, and it wins. `incomplete`: some pair has no outcome
 * and the run was not cancelled (a capture that is made again for a run that was). A run is `partial` when a capture
 * failed or one is missing.
 */
export function foldOutcomes(
  run: Run,
  outcomes: readonly CaptureOutcome[],
  promptVersions: Readonly<Record<string, string>>,
  flags: { readonly interrupted: boolean; readonly incomplete: boolean },
  now: Date,
): FinishedRun {
  const done = outcomes.filter(
    (o): o is Extract<CaptureOutcome, { status: "done" }> => o.status === "done",
  );
  const anyFailed = outcomes.some((o) => o.status === "failed");
  const status = flags.interrupted
    ? "cancelled"
    : anyFailed || flags.incomplete
      ? "partial"
      : "completed";
  return {
    ...run,
    status,
    finishedAt: now.toISOString(),
    needsReview: done.reduce((sum, o) => sum + o.needsReview, 0),
    // Only what was analyzed in every capture that is done: a category that failed anywhere has no honest total. A page
    // where the category does not apply is covered (nothing is missing there), but one page at least must have scored it.
    analyzedCategories: CATEGORIES.filter(
      (category) =>
        done.some((o) => o.analyzed.includes(category)) &&
        done.every((o) => o.analyzed.includes(category) || o.notApplicable?.includes(category)),
    ),
    captures: [...outcomes],
    ...(Object.keys(promptVersions).length > 0 ? { promptVersions: { ...promptVersions } } : {}),
  };
}

export interface ExecuteArgs {
  readonly plan: AnalysisPlan;
  readonly runId: RunId;
  readonly entry: "web" | "mcp";
  readonly repos: RunRepositories;
  readonly steps: readonly Step[];
  /** The AI of this run: made by the caller from the mode of the plan. */
  readonly ai: AiSession;
  readonly clock: Clock;
  readonly signal: AbortSignalLike;
  readonly events: EventChannel;
  /** How many pages this run captures at the same time. */
  readonly concurrency: number;
  /** The places for captures in the whole kernel. */
  readonly limit: Limit;
  /** How often the run says that it is alive, and looks for a request to stop it. */
  readonly liveness: Liveness;
  /** Stops the run, as a cancel of its handle does: a request to stop that another process wrote comes here. */
  readonly stop: () => void;
}

/**
 * The life of a run: the project, the run saved as "running", the tasks (some at the same time), the run saved as it
 * ended, and only then the event that says so, so that whoever reads the run when it hears the end finds the end.
 * The summary is made after that event, from what is saved.
 *
 * A failure of a task is the result of that task. A failure of the storage in the rest of the run is not: it rejects,
 * and if it comes before the end of the run there is no `run_finished`, and the run is left as "partial" if that can
 * still be saved (a run must not stay "running" for ever). A run that was saved as it ended is never touched again.
 */
export async function executeRun(args: ExecuteArgs): Promise<RunSummary> {
  const { plan, runId, repos, signal, events, clock } = args;
  let run: Run | undefined;
  let monitor: Monitor | undefined;
  try {
    const project = await repos.projects.getOrCreate(plan.projectOrigin);
    const [settings, states] = await Promise.all([
      repos.settings.get(),
      repos.findings.states(project.id),
    ]);
    const started: Run = {
      id: runId,
      projectId: project.id,
      startedAt: clock.now().toISOString(),
      finishedAt: null,
      entry: args.entry,
      ai: plan.ai,
      language: plan.language,
      viewports: plan.viewports.map((name) => DEFAULT_VIEWPORTS[name]),
      pages: plan.pages,
      status: "running",
      heartbeatAt: clock.now().toISOString(),
    };
    await repos.runs.save(started);
    run = started;

    const ctx: RunContext = {
      runId,
      projectId: project.id,
      language: plan.language,
      limits: settings.captureLimits,
      states,
      refreshStates: () => repos.findings.states(project.id),
      signal,
      ai: args.ai,
      emit: (event) => events.emit(event),
    };
    const pairs = plan.pages.flatMap((target) =>
      started.viewports.map((viewport) => ({ target, viewport })),
    );
    ctx.emit({ type: "run_started", runId, total: pairs.length });

    // What each pair has finished, at its place in the plan: the beat carries it to the repository, so a run whose
    // process dies still has the captures that were done, and can be ended as cancelled with them.
    const finishedOutcomes = new Array<CaptureOutcome | undefined>(pairs.length).fill(undefined);
    monitor = startMonitor({
      runs: repos.runs,
      runId,
      clock,
      liveness: args.liveness,
      captures: () => finishedOutcomes.filter((outcome) => outcome !== undefined),
      onStop: args.stop,
    });
    const results = await runPairs(
      pairs,
      args.steps,
      ctx,
      args.concurrency,
      args.limit,
      undefined,
      (result, index) => {
        if (result.kind !== "cancelled") finishedOutcomes[index] = result.outcome;
      },
    );
    monitor.stop();
    // Interrupted: a task was cancelled, or the cancel came before one was started. A cancel after the last task is nothing.
    // A page that kept its rules but lost its AI to the cancel is interrupted too: the run did not do all that it was asked.
    const interrupted = results.some(
      (r) => r === undefined || r.kind === "cancelled" || (r.kind === "done" && r.aiCut === true),
    );

    const finished = foldRun(
      started,
      results.filter((result) => result !== undefined),
      interrupted,
      clock.now(),
    );
    // Saved only if the run is still going: a process that took this one for an orphan has ended it, and its end stands.
    const status = await saveEnd(repos.runs, finished);
    run = undefined; // saved as it ended: nothing is left to repair
    ctx.emit({ type: "run_finished", runId, status });
    return summarize(await loadReport(repos, runId, { compare: false }));
  } catch (error) {
    monitor?.stop();
    if (run !== undefined) {
      // Best effort, and never instead of the real error: it is thrown below.
      await repos.runs
        .save({ ...run, status: "partial", finishedAt: clock.now().toISOString() })
        .catch(() => undefined);
    }
    throw error instanceof FlawDotError
      ? error
      : new FlawDotError(
          "INTERNAL",
          "The analysis failed unexpectedly while saving or reading its data.",
          { cause: error },
        );
  }
}
