import * as z from "zod";
import { httpUrlSchema, originOf, parseOrThrow } from "@flawdot/core-model";
import { describeHistory, describeProjects } from "../format-site.js";
import { textResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";

export function createHistoryTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_history",
    title: "Look at the past analyses",
    description:
      "Lists what FlawDot has saved on this computer. Without `url` it lists the sites that were analyzed. With the " +
      "address of a site it lists the finished analyses of that site, the newest first, with their run id, date, " +
      "score, captures and number of problems, including the ones of earlier sessions. It only reads: it starts, " +
      "changes and deletes nothing.",
    inputSchema: z.strictObject({
      url: z
        .string()
        .min(1)
        .max(2048)
        .optional()
        .describe(
          "http or https address of a page of the site; only the site (scheme, host and port) counts. Default: list the sites.",
        ),
      limit: z
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("How many analyses at most. Default 30, the most recent."),
    }),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    async execute(args) {
      const projects = await deps.flawdot.projects();
      if (args.url === undefined) return textResult(describeProjects(projects));

      const origin = originOf(parseOrThrow(httpUrlSchema, args.url, { what: "site address" }));
      // The project is looked for, never created: asking what is saved must not save a site.
      const project = projects.find((candidate) => originOf(candidate.origin) === origin);
      if (project === undefined) {
        return textResult(
          `No analysis of this site is saved yet (${origin}). Call flawdot_analyze to make the first.`,
        );
      }
      const runs = await deps.flawdot.history(
        project.id,
        args.limit === undefined ? {} : { limit: args.limit },
      );
      return textResult(describeHistory(origin, runs));
    },
  });
}
