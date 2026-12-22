import type {
  CaptureOutcome,
  Clock,
  Run,
  RunId,
  RunRepository,
  RunStatus,
} from "@flawdot/core-model";

// A run lives in the process that makes it, and the database is shared with the other processes of FlawDot (the app and
// the MCP server). So a run says every few seconds that its process is alive (the beat), looks every second whether
// another process asked it to stop, and a run that is "running" with no beat for a while is one whose process is gone:
// it is an orphan, and nobody else will ever end it.

export interface Liveness {
  /** How often a run says that it is alive. */
  readonly heartbeatMs: number;
  /** How often a run looks for a request to stop it. */
  readonly stopCheckMs: number;
  /** How long without a beat makes a run that is going an orphan. */
  readonly orphanAfterMs: number;
}

export const DEFAULT_LIVENESS: Liveness = {
  heartbeatMs: 5_000,
  stopCheckMs: 1_000,
  orphanAfterMs: 30_000,
};

/**
 * A run that is going and whose process is gone: no beat for longer than `orphanAfterMs`, or none at all (a run that an
 * older version left going has never beaten). A run that is over is never one.
 */
export function isOrphan(run: Run, now: Date, orphanAfterMs: number): boolean {
  if (run.status !== "running") return false;
  if (run.heartbeatAt === undefined) return true;
  return now.getTime() - Date.parse(run.heartbeatAt) > orphanAfterMs;
}

/**
 * Saves the end of a run that was going. Another process may have ended it meanwhile (it was taken for an orphan while
 * this one was slow): then its end stands, and the status that is returned is the one that is saved. Both ends get here
 * with the same answer, so the run is told to finish with the status that it really has.
 */
export async function saveEnd(
  runs: Pick<RunRepository, "saveIfRunning" | "get">,
  run: Run,
): Promise<Exclude<RunStatus, "running">> {
  const ended = run.status === "running" ? "partial" : run.status;
  if (await runs.saveIfRunning(run)) return ended;
  const stored = (await runs.get(run.id)).status;
  return stored === "running" ? ended : stored;
}

export interface MonitorArgs {
  readonly runs: Pick<RunRepository, "heartbeat" | "cancelRequested">;
  readonly runId: RunId;
  readonly clock: Clock;
  readonly liveness: Liveness;
  /** What the run has captured so far: a beat that finds more than the last one carries it, so a process that dies keeps it. */
  readonly captures: () => readonly CaptureOutcome[];
  /** Stops the run. Called once: when another process asked for it, or when someone else ended the run. */
  readonly onStop: () => void;
}

export interface Monitor {
  /** Ends the beat and the look. Safe to call again; an answer that comes after it is not acted on. */
  stop(): void;
}

/**
 * The beat and the look of a run that is going. Neither throws and neither keeps the process alive: a database that is
 * busy for a few seconds only delays the next beat, and the process that is going to exit is not held by a timer. A beat
 * or a look is not started while the one before it is still waiting for the database.
 */
export function startMonitor(args: MonitorArgs): Monitor {
  let ended = false;
  let stopAsked = false;
  /** How many outcomes the repository already has. */
  let kept = 0;
  let beating = false;
  let looking = false;

  const stopTheRun = (): void => {
    if (ended || stopAsked) return;
    stopAsked = true;
    clearInterval(beatTimer);
    clearInterval(lookTimer);
    args.onStop();
  };

  const beat = async (): Promise<void> => {
    if (ended || stopAsked || beating) return;
    beating = true;
    try {
      const captured = args.captures();
      const news = captured.length !== kept;
      const alive = await args.runs.heartbeat(
        args.runId,
        args.clock.now(),
        news ? captured : undefined,
      );
      if (ended) return;
      if (news && alive) kept = captured.length;
      if (!alive) stopTheRun(); // the run was ended by someone else: it must not go on
    } catch {
      // The database was busy, or the repository failed: the next beat tries again. A run is not failed by a late beat.
    } finally {
      beating = false;
    }
  };

  const look = async (): Promise<void> => {
    if (ended || stopAsked || looking) return;
    looking = true;
    try {
      if (await args.runs.cancelRequested(args.runId)) stopTheRun();
    } catch {
      // The same: the next look tries again.
    } finally {
      looking = false;
    }
  };

  const beatTimer = setInterval(() => void beat(), args.liveness.heartbeatMs);
  const lookTimer = setInterval(() => void look(), args.liveness.stopCheckMs);
  beatTimer.unref();
  lookTimer.unref();

  return {
    stop: () => {
      ended = true;
      clearInterval(beatTimer);
      clearInterval(lookTimer);
    },
  };
}
