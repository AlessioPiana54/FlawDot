import * as z from "zod";
import { FlawDotError, runIdSchema, parseOrThrow, type SkippedPage } from "@flawdot/core-model";
import { plain } from "../format.js";
import { savedReport } from "../past-runs.js";
import { textResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";

const FORMAT_NAME = { pdf: "PDF", markdown: "Markdown", png: "PNG" } as const;

const WHY: Record<SkippedPage["reason"], string> = {
  failed: "the page could not be captured",
  not_run: "the run ended before it got there",
  no_picture: "there is no picture of it",
};

/**
 * The report of a finished run as a file, when the user asks for one: a PDF to hand to someone, a Markdown file with a
 * prompt for each problem, or the annotated PNGs at full size. The pictures of an analysis already come with its result;
 * this is for the files.
 */
export function createExportTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_export",
    title: "Save the report as a file",
    description:
      "Writes the report of a finished analysis as files in the folder of FlawDot on this computer, and says where they " +
      "are. Call it only when the user asks for a file: `pdf` is the report to hand over, `markdown` is the report as " +
      "text with a prompt to fix each problem, `png` is the annotated pictures at full size. The problems that were " +
      "ignored are not in it. Calling it again for the same run writes the same files.",
    inputSchema: z.strictObject({
      runId: z
        .string()
        .min(1)
        .max(64)
        .describe("The run id from flawdot_analyze or flawdot_history."),
      format: z.enum(["pdf", "markdown", "png"]).describe("Which file to write."),
    }),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async execute(args) {
      const exporter = deps.exporters?.[args.format];
      if (exporter === undefined) {
        throw new FlawDotError(
          "INVALID_INPUT",
          `The ${FORMAT_NAME[args.format]} export is not available.`,
        );
      }
      const runId = parseOrThrow(runIdSchema, args.runId, { what: "run id" });
      const going = new FlawDotError(
        "INVALID_INPUT",
        `Run ${runId} is still going: its report is not final. Wait for its result with flawdot_next, or stop it with flawdot_cancel, then try again.`,
      );
      if (deps.runs.current()?.runId === runId) throw going;
      const report = await savedReport(deps, runId);
      // A run of another process is not in the registry of this one: its saved state says that it is going.
      if (report.run.status === "running") throw going;
      const result = await exporter.export(report);
      const lines = [
        result.files.length === 0
          ? `Nothing was written: the ${FORMAT_NAME[args.format]} export of run ${report.run.id} has no file to make.`
          : `Wrote the ${FORMAT_NAME[args.format]} export of run ${report.run.id}:`,
        ...result.files.map((file) => `- ${plain(file.path, 500)}`),
        ...(result.skipped ?? []).map(
          (page) => `Left out: ${plain(page.url, 300)} (${page.viewport}), ${WHY[page.reason]}.`,
        ),
      ];
      return textResult(lines.join("\n"));
    },
  });
}
