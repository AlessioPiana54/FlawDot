import * as z from "zod";
import {
  describeAlreadyOver,
  describeCancel,
  describeClosedOrphan,
  describeNotStoppable,
  describeStopAsked,
  describeStoppedElsewhere,
  type StoppedCounts,
} from "../format-site.js";
import { savedReport } from "../past-runs.js";
import { textResult } from "../result.js";
import type { ReportData } from "@flawdot/core-model";
import { defineTool, type ToolDeps } from "../tool.js";

/** How long a stop that another process must see is waited for, and how often it is looked at. */
const STOP_WAIT_MS = 4_000;
const STOP_POLL_MS = 200;

const countsOf = (report: ReportData): StoppedCounts => ({
  total: report.pages.length,
  done: report.pages.filter((page) => page.status === "done").length,
  failed: report.pages.filter((page) => page.status === "failed").length,
  notRun: report.pages.filter((page) => page.status === "not_run").length,
});

const pause = (ms: number, signal: AbortSignal | undefined): Promise<void> =>
  new Promise((resolve) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/**
 * A run that is saved as running and is not of this session: another process makes it, or nobody does. The kernel stops
 * the first with a request that its process sees, and closes the second.
 */
async function stopElsewhere(
  deps: ToolDeps,
  report: ReportData,
  signal: AbortSignal | undefined,
): Promise<string> {
  const runId = report.run.id;
  const outcome = await deps.flawdot.cancelRun(runId);
  if (outcome === "finished") return describeAlreadyOver(runId);
  if (outcome === "closed") {
    return describeClosedOrphan(runId, countsOf(await savedReport(deps, runId)));
  }
  // The process of the run looks for the request every second: it is waited for a few seconds, not for the whole run.
  const until = Date.now() + STOP_WAIT_MS;
  while (Date.now() < until && signal?.aborted !== true) {
    await pause(STOP_POLL_MS, signal);
    const now = await savedReport(deps, runId);
    if (now.run.status !== "running") return describeStoppedElsewhere(runId, countsOf(now));
  }
  return describeStopAsked(runId);
}

export function createCancelTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_cancel",
    title: "Stop an analysis",
    description:
      "Stops an analysis that is going, the one with the run id or, without one, the one that is going now. What was " +
      "captured before the stop stays saved, and flawdot_next gives the result of it. If a task of the AI was waiting " +
      "for you it is dropped, and the AI is off for the rest of that run. It deletes nothing and can be called again: " +
      "a run that is already over is left as it is.",
    inputSchema: z.strictObject({
      runId: z
        .string()
        .min(1)
        .max(64)
        .optional()
        .describe("The run id that flawdot_analyze gave. Default: the analysis that is going."),
    }),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async execute(args, context) {
      // A run that is not of this session is not going here: it is over, or another process makes it, or nobody does.
      if (args.runId !== undefined && deps.runs.find(args.runId) === undefined) {
        const report = await savedReport(deps, args.runId);
        if (report.run.status !== "running") return textResult(describeAlreadyOver(report.run.id));
        // A kernel that cannot say whether the process of the run is alive cannot stop it either.
        if (report.run.liveness === undefined) {
          return textResult(describeNotStoppable(report.run.id));
        }
        return textResult(await stopElsewhere(deps, report, context.signal));
      }
      // Read before the stop: when the run ends, the task that waited leaves the queue.
      const target = args.runId ?? deps.runs.current()?.runId;
      const aiTaskWaited = target !== undefined && deps.inbox.peek(target) !== undefined;

      const { run, wasGoing } = await deps.runs.cancel(args.runId);
      if (!wasGoing) return textResult(describeAlreadyOver(run.runId));

      // A run that could not be saved rejects: the stop worked all the same, and there are only no numbers to tell.
      const summary = await run.handle.done.catch(() => undefined);
      return textResult(describeCancel(run.runId, summary, aiTaskWaited));
    },
  });
}
