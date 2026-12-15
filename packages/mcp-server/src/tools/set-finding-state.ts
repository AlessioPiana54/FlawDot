import * as z from "zod";
import { FlawDotError, parseOrThrow, runIdSchema, viewportNameSchema } from "@flawdot/core-model";
import { findProblem } from "../finding-target.js";
import { refOf } from "../format.js";
import { describeStateChange } from "../format-site.js";
import { textResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";

export function createSetFindingStateTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_set_finding_state",
    title: "Ignore or bring back a problem",
    description:
      "Marks a problem of a finished run as not worth fixing (a false positive, or not a problem), or brings an " +
      "ignored one back. The mark belongs to the problem and not to the run: it holds for the whole site, so the same " +
      "problem stays out of the scores of the next analyses too. Name the problem by the number of its circle " +
      "(and, if the run has several pictures, the page and viewport), or by its ref, which the result of " +
      "flawdot_next gives for the problems that are ignored. The circle numbers and the pictures of the run are " +
      "made again. It deletes nothing, can be called again, and does not touch a run that is still going.",
    inputSchema: z
      .strictObject({
        runId: z.string().min(1).max(64).describe("The run id that flawdot_analyze gave."),
        action: z
          .enum(["ignore", "reopen"])
          .describe("ignore: leave the problem out of the scores. reopen: count it again."),
        number: z
          .int()
          .positive()
          .optional()
          .describe(
            "The number of the circle of the problem, in the picture and in flawdot_next. Only to ignore. Give this or ref.",
          ),
        ref: z
          .string()
          .regex(/^[0-9a-f]{12}$/)
          .optional()
          .describe(
            "The ref of the problem (12 characters), as flawdot_next lists it for the ignored problems. Give this or number.",
          ),
        page: z
          .string()
          .min(1)
          .max(2048)
          .optional()
          .describe(
            "The address of the page whose picture the number is on, when the run has several pages and the number is on more than one.",
          ),
        viewport: viewportNameSchema
          .optional()
          .describe("The screen size of the picture, when the number is on more than one."),
        reason: z
          .enum(["not_a_problem", "false_positive"])
          .optional()
          .describe("Only to ignore. Default false_positive."),
        scope: z
          .enum(["run", "all"])
          .optional()
          .describe(
            "run (default): make the numbers and pictures again for this run only. all: for every run of the site that has the problem.",
          ),
      })
      .refine((args) => (args.number === undefined) !== (args.ref === undefined), {
        message: "give the number of the circle or the ref, one of the two",
        path: ["number"],
      })
      .refine((args) => args.action === "ignore" || args.number === undefined, {
        message: "a problem that is brought back is named by its ref: it has no circle",
        path: ["number"],
      })
      .refine((args) => args.action === "ignore" || args.reason === undefined, {
        message: "a reason goes only with ignore",
        path: ["reason"],
      }),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async execute(args) {
      if (deps.runs.current()?.runId === args.runId) {
        throw new FlawDotError(
          "INVALID_INPUT",
          `Run ${args.runId} is still going: its numbers are not final. Wait for its result with flawdot_next, or stop it with flawdot_cancel, then try again.`,
        );
      }
      // The run may be one of an earlier session, so it is not in the registry: its id is read as an id here.
      const report = await deps.flawdot.report(
        parseOrThrow(runIdSchema, args.runId, { what: "run id" }),
      );
      const problem = findProblem(report, {
        number: args.number,
        ref: args.ref,
        page: args.page,
        viewport: args.viewport,
      });

      const scope = args.scope ?? "run";
      const { redrawFailed } = await deps.flawdot.setFindingState({
        runId: report.run.id,
        fingerprint: problem.fingerprint,
        change:
          args.action === "ignore"
            ? { kind: "ignored", reason: args.reason ?? "false_positive" }
            : { kind: "open" },
        scope,
      });
      return textResult(
        describeStateChange({
          runId: report.run.id,
          title: problem.title,
          ref: refOf(problem.fingerprint),
          action: args.action,
          scope,
          redrawFailed,
        }),
      );
    },
  });
}
