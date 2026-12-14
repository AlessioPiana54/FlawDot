import * as z from "zod";
import { describeAlreadyOver, describeCancel, describeNotStoppable } from "../format-site.js";
import { savedReport } from "../past-runs.js";
import { textResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";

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
    async execute(args) {
      // A run that is not of this session cannot be going here: it is over, or it is not this server's to stop.
      if (args.runId !== undefined && deps.runs.find(args.runId) === undefined) {
        const report = await savedReport(deps, args.runId);
        return textResult(
          report.run.status === "running"
            ? describeNotStoppable(report.run.id)
            : describeAlreadyOver(report.run.id),
        );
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
