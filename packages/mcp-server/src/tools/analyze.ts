import * as z from "zod";
import {
  FlawDotError,
  REPORT_LANGUAGES,
  VIEWPORT_NAMES,
  httpUrlSchema,
  originOf,
  pagesPlan,
  parseOrThrow,
  singlePagePlan,
  reportLanguageSchema,
  viewportNameSchema,
} from "@flawdot/core-model";
import { describeStarted } from "../format.js";
import { describeEstimate } from "../format-site.js";
import { textResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";

const MAX_PAGES = 100;

export function createAnalyzeTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_analyze",
    title: "Analyze a web page",
    description:
      "Captures a web page (http or https, localhost included) at the chosen screen sizes, runs the accessibility " +
      "checks of axe-core on it and draws numbered circles on the screenshot. With only `url` it analyzes that page. " +
      "To analyze several pages of a site, call flawdot_discover first and give `pages`, the addresses that it " +
      "listed: the user is asked to confirm the captures and the time before it starts (or, if the client cannot ask, " +
      "this returns the estimate and starts nothing until it is called again with `confirmed: true`). It starts the " +
      "analysis in the background and returns a run id at once: the result comes with flawdot_next. It only reads " +
      "the pages: it never fills a form or clicks. A page behind a login needs flawdot_login first.",
    inputSchema: z
      .strictObject({
        url: z
          .string()
          .min(1)
          .max(2048)
          .describe(
            "http or https address of the page, for example http://localhost:3000/. With `pages`: the address of the site, which every page must be on.",
          ),
        pages: z
          .array(z.string().min(1).max(2048))
          .min(1)
          .max(MAX_PAGES)
          .optional()
          .describe(
            "Addresses of the pages to analyze, taken from the list of flawdot_discover (the pages of one site). Default: only `url`.",
          ),
        confirmed: z
          .boolean()
          .optional()
          .describe(
            "True only after the user said yes to the estimate that this returned. Only with `pages`; the user is asked through the client when it can ask.",
          ),
        viewports: z
          .array(viewportNameSchema)
          .min(1)
          .max(VIEWPORT_NAMES.length)
          .optional()
          .describe(
            "Screen sizes: desktop is 1440 px wide, tablet 768 px, mobile 390 px. Default: the settings (desktop and mobile).",
          ),
        language: reportLanguageSchema
          .optional()
          .describe(
            `Language of the texts of the rules (${REPORT_LANGUAGES.join(" or ")}). Default: the settings.`,
          ),
      })
      // A page alone has nothing to confirm: `confirmed` without `pages` is a mistake, not an option.
      .refine((args) => args.confirmed === undefined || args.pages !== undefined, {
        message: "`confirmed` goes with `pages`",
        path: ["confirmed"],
      }),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async execute(args, context) {
      const settings = await deps.settings.get();
      const options = {
        viewports: args.viewports ?? settings.viewports,
        language: args.language ?? settings.defaultLanguage,
        ai: deps.ai,
      };

      if (args.pages === undefined) {
        // From here to `start` nothing is awaited: the check that no other run is going and the start are one step.
        const plan = singlePagePlan(args.url, options);
        const run = deps.runs.start(plan, () => deps.flawdot.analyze(plan));
        return textResult(describeStarted(run.runId, plan));
      }

      const site = originOf(parseOrThrow(httpUrlSchema, args.url, { what: "site address" }));
      const plan = pagesPlan(
        args.pages.map((page) => deps.discoveries.target(page)),
        options,
      );
      if (plan.projectOrigin !== site) {
        throw new FlawDotError(
          "INVALID_INPUT",
          `Every page must be on the site ${site}, the one of url.`,
        );
      }

      // One page, or an analysis that is already going, has nothing to ask: the first is small, and for the second the
      // start says which run it is.
      if (plan.pages.length > 1 && args.confirmed !== true && deps.runs.current() === undefined) {
        const estimate = describeEstimate(plan, deps.flawdot.estimate(plan));
        const answer = await context.confirm?.(`${estimate} Start the analysis?`);
        if (answer === false) {
          return textResult("Not started: the user did not confirm. Nothing was analyzed.");
        }
        if (answer === undefined) {
          // The client cannot be asked, or failed to ask: Claude asks the user and calls again.
          return textResult(
            `${estimate}\nNothing was started. Ask the user, then call flawdot_analyze again with the same url and pages and confirmed: true.`,
          );
        }
      }
      // The question above is awaited, but the check that no other run is going and the start are still one step.
      const run = deps.runs.start(plan, () => deps.flawdot.analyze(plan));
      return textResult(describeStarted(run.runId, plan));
    },
  });
}
