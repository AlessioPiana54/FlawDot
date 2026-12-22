import {
  CATEGORIES,
  FlawDotError,
  originOf,
  type PageTarget,
  type Viewport,
} from "@flawdot/core-model";
import { toErrorShape } from "./errors.js";
import type { Limit } from "./limiter.js";
import { mapPool } from "./pool.js";
import {
  capturedOf,
  locate,
  newTask,
  type RunContext,
  type Step,
  type TaskResult,
  type TaskState,
} from "./task.js";

/** How many pages are captured at the same time, when nobody says: the browser and the site are asked for two at once. */
export const CAPTURE_MAX_CONCURRENT = 2;

/** A page at a viewport: the unit of work of a run. */
export interface Pair {
  readonly target: PageTarget;
  readonly viewport: Viewport;
}

/**
 * Runs one task through the steps. It never throws: whatever goes wrong in the task is the result of that task, a failed
 * capture that can be tried again. That includes a failure to save its findings: the findings are saved whole or not at
 * all, so nothing of the task is left behind. A failure of the storage that stops the whole run is another thing, and
 * `executeRun` takes it.
 */
export async function runTask(
  steps: readonly Step[],
  task: TaskState,
  ctx: RunContext,
): Promise<TaskResult> {
  const base = { url: task.target.url, viewport: task.viewport.name } as const;
  const stopped = (step: Step): boolean => step.interruptible === true && ctx.signal.aborted;
  try {
    for (const step of steps) {
      if (stopped(step)) return { kind: "cancelled" };
      await step.run(task, ctx);
      if (stopped(step)) return { kind: "cancelled" }; // the browser was busy while the user cancelled: nothing is kept
    }
    return {
      kind: "done",
      outcome: {
        ...base,
        status: "done",
        screenshot: capturedOf(task).screenshot, // a task that has no capture must not look done
        annotatedPath: task.annotatedPath,
        ...categoriesOf(task),
        needsReview: task.needsReview,
        analysisFailures: task.problems.length,
        ...(Object.keys(task.names).length > 0 ? { names: task.names } : {}),
      },
      ...(Object.keys(task.promptVersions).length > 0
        ? { promptVersions: task.promptVersions }
        : {}),
      ...(task.aiCut === true ? { aiCut: true as const } : {}),
    };
  } catch (error) {
    // Once the user has cancelled, whatever the work throws is that: the browser is closed under it.
    if (ctx.signal.aborted) return { kind: "cancelled" };
    const shape = toErrorShape(
      error,
      `Capturing ${originOf(task.target.url)} failed unexpectedly.`,
    );
    ctx.emit({ type: "capture_failed", ...locate(task, ctx.runId), error: shape });
    return { kind: "failed", outcome: { ...base, status: "failed", error: shape } };
  }
}

/**
 * The categories of a task for its outcome, in the order of `CATEGORIES`. One that was analyzed is never also not
 * applicable (two analyzers can share a category: the one that scored it wins), and `notApplicable` is written only
 * when there is one, as `names` is, so an outcome that has none is the one that older runs have.
 */
function categoriesOf(task: TaskState) {
  const analyzed = CATEGORIES.filter((category) => task.analyzed.includes(category));
  const notApplicable = CATEGORIES.filter(
    (category) => task.notApplicable.includes(category) && !analyzed.includes(category),
  );
  return { analyzed, ...(notApplicable.length > 0 ? { notApplicable } : {}) };
}

/**
 * Runs the pairs through the steps, at most `concurrency` of them at the same time in this run and at most the places of
 * `limit` in the whole kernel (two runs, or a run and a capture that is made again, share the places). The pairs are
 * started in their order, and the result of each is at its own place, so the order of the results does not depend on which
 * ends first. A pair that was not started is `undefined`: once the run is cancelled no pair is started, and one that waits
 * for a place when the cancel comes ends as cancelled without a capture. A task never throws (see {@link runTask}).
 */
export function runPairs(
  pairs: readonly Pair[],
  steps: readonly Step[],
  ctx: RunContext,
  concurrency: number,
  limit: Limit,
  task: (pair: Pair) => TaskState = (pair) => newTask(pair.target, pair.viewport),
  /** Told the result of each task as it ends, with the place of its pair: a run keeps what is finished while it goes. */
  onResult?: (result: TaskResult, index: number) => void,
): Promise<(TaskResult | undefined)[]> {
  return mapPool(
    pairs,
    concurrency,
    (pair, index) =>
      limit(async (): Promise<TaskResult> => {
        if (ctx.signal.aborted) return { kind: "cancelled" };
        const result = await runTask(steps, task(pair), ctx);
        onResult?.(result, index);
        return result;
      }, ctx.signal).catch((error: unknown): TaskResult => {
        // Left the queue because of the cancel: it never had a place, and it is a cancelled pair, not a failure.
        if (ctx.signal.aborted && error instanceof FlawDotError && error.code === "CANCELLED") {
          return { kind: "cancelled" };
        }
        throw error;
      }),
    ctx.signal,
  );
}
