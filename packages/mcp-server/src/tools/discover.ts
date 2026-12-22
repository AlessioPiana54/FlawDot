import * as z from "zod";
import { VIEWPORT_NAMES, viewportNameSchema, type DiscoverOptions } from "@flawdot/core-model";
import { describeDiscovery } from "../format-site.js";
import { textResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export function createDiscoverTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_discover",
    title: "Find the pages of a site",
    description:
      "Looks at a site (http or https, localhost included) and lists its pages: it reads the sitemap, follows the links " +
      "and groups the pages that share a template, so that one page stands for each template. It returns the options " +
      "to analyze (the recommended pages, all the pages, one page) with how many captures and minutes each takes, " +
      "the pages of the recommended option, and notes about what it found (a robots.txt that disallows pages, a site " +
      "with no sitemap). It only reads the site and starts no analysis: to analyze the pages that were chosen, call " +
      "flawdot_analyze with them.",
    inputSchema: z.strictObject({
      url: z
        .string()
        .min(1)
        .max(2048)
        .describe(
          "http or https address of the site, usually its home page, for example https://shop.example/",
        ),
      limit: z
        .int()
        .min(1)
        .max(MAX_LIMIT)
        .optional()
        .describe(
          `How many pages at most the recommended option has. Default ${String(DEFAULT_LIMIT)}.`,
        ),
      viewports: z
        .array(viewportNameSchema)
        .min(1)
        .max(VIEWPORT_NAMES.length)
        .optional()
        .describe(
          "Screen sizes of the captures, for the time it takes: desktop, tablet, mobile. Default: the settings.",
        ),
      respectRobots: z
        .boolean()
        .optional()
        .describe(
          "Leave out the pages that the robots.txt of the site disallows. Default false: look again with true only after the user said so.",
        ),
    }),
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async execute(args, context) {
      const settings = await deps.settings.get();
      const limit = args.limit ?? DEFAULT_LIMIT;
      const options: DiscoverOptions = {
        coverage: "site",
        viewports: args.viewports ?? settings.viewports,
        ai: deps.ai,
        limit,
        // Discovery counts the links only when the sitemap already fills the limit, which is when the page that stands
        // for a template is chosen by little: asking for it costs nothing the rest of the time.
        countInLinks: true,
        ...(args.respectRobots === undefined ? {} : { respectRobots: args.respectRobots }),
      };
      const result = await deps.flawdot.discover(args.url, options, context.signal);
      // The pages that were found are what `flawdot_analyze` takes: it needs their templates to be the same ones.
      deps.discoveries.remember(result);
      await deps.discoveries.persist(result);
      return textResult(describeDiscovery(result, limit));
    },
  });
}
