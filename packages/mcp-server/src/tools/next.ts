import * as z from "zod";
import { FlawDotError, type AiAnalysisRequest, type ReportData } from "@flawdot/core-model";
import { allCapturesFailed, describeProgress, describeReport, plain } from "../format.js";
import { describeTask } from "../format-task.js";
import { savedReport } from "../past-runs.js";
import { UNEXPECTED, logError, textResult, type ToolContent, type ToolResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";
import { waitUntilSettled } from "../wait.js";

export function createNextTool(deps: ToolDeps) {
  /** One picture, or the reason there is none: a picture that cannot be read does not take the result with it. */
  async function readPicture(
    path: string,
    place: number,
  ): Promise<{ image: ToolContent } | { missing: string }> {
    try {
      return { image: { type: "image", ...(await deps.images(path)) } };
    } catch (error) {
      if (error instanceof FlawDotError) {
        return { missing: `Image ${String(place)} is not attached: ${plain(error.message, 300)}` };
      }
      logError(error, deps.log);
      return { missing: `Image ${String(place)} is not attached: ${UNEXPECTED}` };
    }
  }

  /** A task for Claude Code: the text and the picture of the tile. A picture that cannot be read is a note, not a failure. */
  async function taskResult(request: AiAnalysisRequest): Promise<ToolResult> {
    const picture = await readPicture(request.image.path, 1);
    const note = "missing" in picture ? [picture.missing] : [];
    const content: ToolContent[] = [
      { type: "text", text: [describeTask(request), ...note].join("\n") },
      ...("image" in picture ? [picture.image] : []),
    ];
    return { content };
  }

  /** The result of a run as text and pictures. `saved`: it is read from the database, not followed in this session. */
  async function reportResult(report: ReportData, saved: boolean): Promise<ToolResult> {
    const { text, pictures } = describeReport(report, { unfinished: saved });
    const read = await Promise.all(pictures.map((path, index) => readPicture(path, index + 1)));
    const notes = read.flatMap((entry) => ("missing" in entry ? [entry.missing] : []));
    const images = read.flatMap((entry) => ("image" in entry ? [entry.image] : []));

    const content: ToolContent[] = [{ type: "text", text: [text, ...notes].join("\n") }, ...images];
    // A run saved as running has captured what it has so far: nothing analyzed yet is not a failure.
    const failed = allCapturesFailed(report) && report.run.status !== "running";
    return failed ? { content, isError: true } : { content };
  }

  return defineTool({
    name: "flawdot_next",
    title: "Get the state or the result of an analysis",
    description:
      "Returns the state of an analysis started with flawdot_analyze. It waits up to about 20 seconds. If the analysis " +
      "needs your eyes, it returns a task: a picture of a part of the page with numbered circles, the instructions and " +
      "the list of elements; answer it with flawdot_record_findings, then call this again. If the analysis ends, it " +
      "returns the result: the scores per category, the numbered problems with how to fix them, and the annotated " +
      "screenshot, whose circles have the same numbers. Otherwise it returns how many captures are done. It changes " +
      "nothing: it can be called again, and gives the same task until it is answered, and the same result for a " +
      "finished run.",
    inputSchema: z.strictObject({
      runId: z.string().min(1).max(64).describe("The run id that flawdot_analyze gave."),
    }),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async execute(args, context): Promise<ToolResult> {
      const run = deps.runs.find(args.runId);
      // Not a run of this session: it is read from the database as it was saved (a run of an earlier session).
      if (run === undefined) return reportResult(await savedReport(deps, args.runId), true);

      // A task that waits comes first: while the AI waits for Claude Code the run is not over, and a task that Claude
      // did not answer is handed out again, the same one, until it is.
      if (deps.inbox.peek(run.runId) === undefined && !run.isOver()) {
        const stop = new AbortController();
        const unsubscribe = run.subscribe(({ total, done, failed }) => {
          context.progress?.({
            progress: done + failed,
            total,
            message: `${String(done)} of ${String(total)} captures done (${String(failed)} failed).`,
          });
        });
        try {
          const outcome = await waitUntilSettled(
            Promise.race([run.over, deps.inbox.whenPending(run.runId, stop.signal)]),
            deps.waitMs,
            context.signal,
          );
          if (outcome === "aborted") {
            return textResult(
              "The wait was cancelled. The analysis goes on: call flawdot_next again to follow it.",
            );
          }
          // Neither a task nor the end: the time is up, or the task that woke us is gone (its request was given up).
          // Either way the answer is the progress, and never a wait for the end of the run, which has no limit.
          if (deps.inbox.peek(run.runId) === undefined && !run.isOver()) {
            return textResult(describeProgress(run.runId, run.progress()));
          }
        } finally {
          unsubscribe();
          stop.abort(); // the wait ends here: nothing of it stays in the queue
        }
      }

      const request = deps.inbox.peek(run.runId);
      if (request !== undefined) return taskResult(request);

      // A run that could not be saved rejects here, and the error goes out through the one translator.
      await run.handle.done;
      return reportResult(await deps.flawdot.report(run.runId), false);
    },
  });
}
