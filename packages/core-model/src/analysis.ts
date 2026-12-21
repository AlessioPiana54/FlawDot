import * as z from "zod";
import {
  aiModeSchema,
  httpUrlSchema,
  pageTargetSchema,
  reportLanguageSchema,
  runStatusSchema,
  viewportNameSchema,
  type AiMode,
  type PageTarget,
  type ReportLanguage,
  type ViewportName,
} from "./domain.js";
import { FlawDotError, canonicalAddress, originOf, pathOf } from "./errors.js";
import { findingStateChangeSchema, fingerprintSchema } from "./finding.js";
import { projectIdSchema, runIdSchema } from "./ids.js";
import { parseOrThrow } from "./parse.js";
import { bandSchema } from "./scoring.js";

const hasNoDuplicates = (values: readonly string[]): boolean =>
  new Set(values).size === values.length;
const count = z.int().nonnegative();

/**
 * What to analyze. It comes from outside (an MCP tool call, an HTTP body), so it is checked and strict: a key that is
 * not part of it is an error. The run is told how it was started (`entry`) by whoever builds the kernel, not by the plan,
 * because a client of the web server must not be able to claim to be something else.
 */
export const analysisPlanSchema = z
  .strictObject({
    projectOrigin: httpUrlSchema, // "http://localhost:3000": only scheme, host and port count
    pages: z.array(pageTargetSchema).min(1),
    viewports: z.array(viewportNameSchema).min(1),
    language: reportLanguageSchema,
    ai: aiModeSchema,
  })
  // "http://a.com", "http://a.com/" and "HTTP://A.com/#top" are one page, and it must not be captured, or counted, twice.
  .refine((plan) => hasNoDuplicates(plan.pages.map((page) => canonicalAddress(page.url))), {
    message: "A page appears twice",
    path: ["pages"],
  })
  .refine((plan) => hasNoDuplicates(plan.viewports), {
    message: "A viewport appears twice",
    path: ["viewports"],
  })
  // A project is one site: a plan that mixed sites would put their findings and their "ignore" states together.
  .refine(
    (plan) => plan.pages.every((page) => originOf(page.url) === originOf(plan.projectOrigin)),
    { message: "Every page must be on the origin of the project", path: ["pages"] },
  );
export type AnalysisPlan = z.infer<typeof analysisPlanSchema>;

/**
 * Ignoring a problem, or bringing it back. It is tied to the fingerprint and holds for the whole project; `scope` says
 * which saved runs get their circle numbers and pictures made again now: only the named run (the default) or every run
 * of the project that has the problem. The report of any run is right either way, because the ignore is read when it is built.
 */
export const setFindingStateInputSchema = z.strictObject({
  runId: runIdSchema,
  fingerprint: fingerprintSchema,
  change: findingStateChangeSchema,
  scope: z.enum(["run", "all"]).default("run"),
});
export type SetFindingStateInput = z.input<typeof setFindingStateInputSchema>;

/**
 * The template of a page alone: its path, and the route of a router with a hash after it, written as discovery writes
 * a pattern (`/#/about`, `/app/#/about`). A route is the only fragment that `canonicalAddress` keeps.
 */
function pageTemplate(address: string): string {
  const path = pathOf(address);
  const hash = address.indexOf("#");
  return hash === -1 ? path : `${path === "/" ? "" : path}/${address.slice(hash)}`;
}

/**
 * The plan of one page, from the address the user typed. The origin is the project, the template is the path and the
 * route of a router with a hash, if any (a page alone is its own template), and the address is written one way, with no
 * fragment but such a route. Throws INVALID_INPUT for an address that is not http or https or carries a password, and
 * for a viewport that is missing or twice. The message names where the problem is, never what was typed.
 */
export function singlePagePlan(
  url: string,
  options: {
    readonly viewports: readonly ViewportName[];
    readonly language: ReportLanguage;
    readonly ai: AiMode;
  },
): AnalysisPlan {
  const address = canonicalAddress(parseOrThrow(httpUrlSchema, url, { what: "page address" }));
  return parseOrThrow(
    analysisPlanSchema,
    {
      projectOrigin: originOf(address),
      pages: [{ url: address, templateKey: pageTemplate(address), templateSize: 1 }],
      viewports: [...options.viewports],
      language: options.language,
      ai: options.ai,
    },
    { what: "analysis plan" },
  );
}

/**
 * The plan of the pages that were chosen, each with its template as discovery gave it (the template is part of the
 * identity of a problem, so it must not be guessed from the path). The origin of the first page is the project. Every
 * address is written one way, with no fragment but the route of a router with a hash. Throws INVALID_INPUT for no page,
 * an address that is not http or https or carries a password, a page twice (two routes are two pages), pages of two
 * sites, and a viewport that is missing or twice. The message names where the problem is, never what was typed.
 */
export function pagesPlan(
  pages: readonly PageTarget[],
  options: {
    readonly viewports: readonly ViewportName[];
    readonly language: ReportLanguage;
    readonly ai: AiMode;
  },
): AnalysisPlan {
  const targets = pages.map((page) => ({
    ...page,
    url: canonicalAddress(parseOrThrow(httpUrlSchema, page.url, { what: "page address" })),
  }));
  const [first] = targets;
  if (first === undefined) {
    throw new FlawDotError("INVALID_INPUT", "An analysis needs at least one page.");
  }
  return parseOrThrow(
    analysisPlanSchema,
    {
      projectOrigin: originOf(first.url),
      pages: targets,
      viewports: [...options.viewports],
      language: options.language,
      ai: options.ai,
    },
    { what: "analysis plan" },
  );
}

/** What a finished run comes to, in numbers: what `RunHandle.done` gives, and what a list of past runs shows. */
export const runSummarySchema = z.object({
  runId: runIdSchema,
  projectId: projectIdSchema,
  status: runStatusSchema.exclude(["running"]), // a summary is of a run that is over
  entry: z.enum(["web", "mcp"]),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  /** `notRun` are the pairs of page and viewport that were never reached because the run was cancelled. */
  captures: z.object({ total: count, done: count, failed: count, notRun: count }),
  /** The findings that count: the ones that are not ignored, on the captures that are done. */
  findings: count,
  score: z.int().min(0).max(100).nullable(), // "—" when nothing was analyzed
  band: bandSchema.nullable(),
  needsReview: count,
});
export type RunSummary = z.infer<typeof runSummarySchema>;
