import {
  FlawDotError,
  canonicalAddress,
  type AiMode,
  type AbortSignalLike,
  type CaptureOutcome,
  type Clock,
  type Run,
  type RunId,
  type RunSummary,
  type ViewportName,
} from "@flawdot/core-model";
import type { AiSession } from "./ai-session.js";
import type { EventChannel } from "./event-channel.js";
import type { Limit } from "./limiter.js";
import { loadReport } from "./load-report.js";
import { summarize } from "./report.js";
import { foldOutcomes, type RunRepositories } from "./run.js";
import { runPairs, type Pair } from "./scheduler.js";
import { isOrphan, saveEnd, startMonitor, type Liveness, type Monitor } from "./liveness.js";
import { newTask, type RunContext, type Step } from "./task.js";

export interface RetryArgs {
  readonly runId: RunId;
  readonly url: string;
  readonly viewport: ViewportName;
  readonly repos: RunRepositories;
  readonly steps: readonly Step[];
  /** The AI of the retry, made from the mode of the run: a retry has an AI of its own, with nothing used yet. */
  readonly makeAi: (mode: AiMode) => AiSession;
  readonly clock: Clock;
  readonly signal: AbortSignalLike;
  readonly events: EventChannel;
  readonly concurrency: number;
  readonly limit: Limit;
  /** To tell a run that another process is making from one whose process is gone. */
  readonly liveness: Liveness;
  /** Stops the retry, as a cancel of its handle does: a request to stop that another process wrote comes here. */
  readonly stop: () => void;
}

const refuse = (message: string): never => {
  throw new FlawDotError("INVALID_INPUT", message);
};

/** The pair of the run that is asked for, and the outcome it has now, if it has one. */
function resolvePair(
  run: Run,
  url: string,
  name: ViewportName,
): { readonly pair: Pair; readonly outcome: CaptureOutcome | undefined } {
  const address = canonicalAddress(url);
  const target = run.pages.find((page) => canonicalAddress(page.url) === address);
  const viewport = run.viewports.find((candidate) => candidate.name === name);
  if (target === undefined || viewport === undefined) {
    return refuse("That page and viewport are not part of this analysis.");
  }
  const outcome = run.captures?.find(
    (capture) => capture.url === target.url && capture.viewport === name,
  );
  if (outcome?.status === "done")
    return refuse("That page was already captured: there is nothing to make again.");
  return { pair: { target, viewport }, outcome };
}

/**
 * Makes one capture again for a run that is over: one that failed, or one that was never made because the run was cancelled.
 * It is a run of one task, through the same steps and the same places for captures as any, and what it gives is the whole
 * run again: the new outcome takes the place of the old one (or its empty place), the findings of the first attempt are
 * removed, and the status, the problems to check, the categories and the prompt versions are made again from every
 * capture. A run that was cancelled stays cancelled while a pair is still missing, and is partial if none is missing and
 * one failed. If the retry is cancelled, or ends before it is saved, the run is as it was.
 *
 * `run_started` says `total: 1`: the captures that this handle makes. Errors reject, as for a run: a run that is not there,
 * a pair that is not part of it, one that is done.
 */
export async function executeRetry(args: RetryArgs): Promise<RunSummary> {
  const { runId, repos, events, clock } = args;
  let monitor: Monitor | undefined;
  try {
    const run = await repos.runs.get(runId);
    // A run that is going, in this process or in another, is not made again under its feet. One that nobody makes any
    // more (no beat for a while) is: the capture ends it as partial.
    if (run.status === "running" && !isOrphan(run, clock.now(), args.liveness.orphanAfterMs)) {
      refuse("That analysis is still going on in another process.");
    }
    const { pair } = resolvePair(run, args.url, args.viewport);
    // A run that nobody makes is taken by this retry: it beats, so that nobody else takes it or closes it as an orphan, and
    // it can be asked to stop. The taking is one step in the repository: of two retries that start together, one gets the
    // run and the other is told that it is going. A run that is over has no beat and nothing to stop.
    if (run.status === "running") {
      const now = clock.now();
      const taken = await repos.runs.heartbeat(
        runId,
        now,
        undefined,
        new Date(now.getTime() - args.liveness.orphanAfterMs),
      );
      if (!taken) refuse("That analysis is still going on in another process.");
      monitor = startMonitor({
        runs: repos.runs,
        runId,
        clock,
        liveness: args.liveness,
        captures: () => [],
        onStop: args.stop,
      });
    }
    const [settings, states] = await Promise.all([
      repos.settings.get(),
      repos.findings.states(run.projectId),
    ]);
    const ctx: RunContext = {
      runId,
      projectId: run.projectId,
      language: run.language,
      limits: settings.captureLimits,
      states,
      refreshStates: () => repos.findings.states(run.projectId),
      signal: args.signal,
      ai: args.makeAi(run.ai),
      emit: (event) => events.emit(event),
    };
    ctx.emit({ type: "run_started", runId, total: 1 });

    const [result] = await runPairs([pair], args.steps, ctx, args.concurrency, args.limit, (p) =>
      newTask(p.target, p.viewport, { replacing: true }),
    );
    monitor?.stop();
    if (result === undefined || result.kind === "cancelled") {
      // A run that was left "running" by a process that died is partial, and is saved so: nothing else will end it.
      let status = run.status === "running" ? "partial" : run.status;
      if (status !== run.status) {
        status = await saveEnd(repos.runs, {
          ...run,
          status,
          finishedAt: clock.now().toISOString(),
        });
      }
      ctx.emit({ type: "run_finished", runId, status });
      return summarize(await loadReport(repos, runId, { compare: false }));
    }

    // The run is read again: while the capture was made, another change (an ignore that redraws the pictures) may have saved
    // it, and what is written back must hold that, not the run as it was when the retry began.
    const latest = await repos.runs.get(runId);
    // Every pair of the plan in its order, with the outcome it has now: the new one, the old one, or none.
    const outcomes: CaptureOutcome[] = [];
    for (const target of latest.pages) {
      for (const viewport of latest.viewports) {
        const now =
          target.url === pair.target.url && viewport.name === pair.viewport.name
            ? result.outcome
            : latest.captures?.find((c) => c.url === target.url && c.viewport === viewport.name);
        if (now !== undefined) outcomes.push(now);
      }
    }
    const missing = latest.pages.length * latest.viewports.length - outcomes.length;
    const promptVersions = {
      ...latest.promptVersions,
      ...(result.kind === "done" ? result.promptVersions : undefined),
    };
    const finished = foldOutcomes(
      latest,
      outcomes,
      promptVersions,
      { interrupted: missing > 0 && latest.status === "cancelled", incomplete: missing > 0 },
      clock.now(),
    );
    const status =
      latest.status === "running"
        ? await saveEnd(repos.runs, finished)
        : (await repos.runs.save(finished), finished.status);
    ctx.emit({ type: "run_finished", runId, status });
    return summarize(await loadReport(repos, runId, { compare: false }));
  } catch (error) {
    monitor?.stop();
    throw error instanceof FlawDotError
      ? error
      : new FlawDotError(
          "INTERNAL",
          "The capture could not be made again: its data could not be saved or read.",
          { cause: error },
        );
  }
}
