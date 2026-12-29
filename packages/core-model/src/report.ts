import * as z from "zod";
import {
  ELEMENT_NAME_MAX,
  aiModeSchema,
  categorySchema,
  httpUrlSchema,
  reportLanguageSchema,
  runStatusSchema,
  severitySchema,
  viewportNameSchema,
} from "./domain.js";
import { flawDotErrorShapeSchema } from "./errors.js";
import { findingSchema } from "./finding.js";
import { findingIdSchema, projectIdSchema, runIdSchema } from "./ids.js";
import { bandSchema, categoryWeightsSchema } from "./scoring.js";

// What a report is made of. It is built from what is saved (the findings, the "ignore" states, the outcome of each
// capture) and the weights in force at the moment, so it is never stored. The objects are not strict on purpose:
// the tasks that add to a report (the comparison with the last run, the "Show N more" lists) add optional fields.

const count = z.int().nonnegative();
const score = z.int().min(0).max(100).nullable(); // null is "—": that category was not analyzed

/**
 * A finding is not extended with a field: its schema has a rule of its own, so the pair is kept apart. `name` is the
 * visible name of the element of the finding, when it has one: it is page text, and is shown quoted, as data.
 */
export const reportFindingSchema = z.object({
  finding: findingSchema,
  ignored: z.boolean(),
  name: z.string().max(ELEMENT_NAME_MAX).optional(),
  /**
   * How it stands against the last completed run of the project. Absent when there is nothing to compare with: no
   * earlier run, a run that is not over, an ignored problem, or a page that the earlier run did not analyze.
   */
  comparison: z.enum(["new", "still_open"]).optional(),
  /**
   * How many findings of this page and viewport have the same fingerprint (two elements whose selectors are alike).
   * Ignoring one hides all of them, so the screen says how many. Written only when there is more than one.
   */
  occurrences: z.int().min(2).optional(),
});
export type ReportFinding = z.infer<typeof reportFindingSchema>;

/**
 * The findings of one rule on one page, as one entry: "Image has no text alternative, 33 elements, circles 3-8 and
 * 10". It is built once, in the kernel, so the screen, the PDF and the text for Claude Code say the same thing. The
 * ignored findings are not in it. The members are in `findingIds`, in the order of their circle numbers.
 */
export const ruleGroupSchema = z.object({
  ruleKey: z.string().min(1),
  category: categorySchema,
  /** The most serious of the members. */
  severity: severitySchema,
  source: z.enum(["rule", "ai"]),
  title: z.string().min(1),
  /** How many elements it is about: the count of the rule (axe counts the ones beyond the circles), or the members. */
  elements: z.int().positive(),
  /** The circle numbers of the members that have one, rising. */
  numbers: z.array(z.int().positive()),
  /** Whether a member is a problem of the whole page, with no circle. */
  onPage: z.boolean(),
  findingIds: z.array(findingIdSchema).min(1),
});
export type RuleGroup = z.infer<typeof ruleGroupSchema>;

/**
 * The suggestions of the AI of one category: the first ones are shown and the rest is behind "Show N more". They are
 * all numbered and all count in the score; this only says which are folded. The ones of a rule are never folded.
 */
export const suggestionListSchema = z.object({
  category: categorySchema,
  shown: z.array(findingIdSchema),
  more: z.array(findingIdSchema),
});
export type SuggestionList = z.infer<typeof suggestionListSchema>;

/** One page at one viewport. `not_run`: the run was cancelled before it got there. */
export const reportPageSchema = z.object({
  url: httpUrlSchema,
  templateKey: z.string().min(1),
  templateSize: z.int().positive(),
  viewport: viewportNameSchema,
  /**
   * The width in CSS pixels of the viewport that the page was captured with. The screenshot is this wide times the pixel
   * ratio, so the screen works out the density of the picture from it. Absent in reports saved before it was written: the
   * default width of the viewport is then the one to use.
   */
  viewportWidth: z.int().positive().optional(),
  status: z.enum(["done", "failed", "not_run"]),
  error: flawDotErrorShapeSchema.nullable(),
  screenshot: z
    .object({ path: z.string().min(1), width: z.int().positive(), height: z.int().positive() })
    .nullable(),
  annotatedPath: z.string().min(1).nullable(),
  categories: z.object({ ui: score, ux: score, accessibility: score, conversion: score }),
  /**
   * The categories whose score is `null` because the analyzer judged that they do not apply to this page (shown as
   * "n/a"), and not because they were not analyzed ("—"). Absent when there are none: older reports have none.
   */
  notApplicable: z.array(categorySchema).optional(),
  score,
  band: bandSchema.nullable(),
  /** In the order of the circle numbers, the ones with no number last. Ignored ones are here, marked. */
  findings: z.array(reportFindingSchema),
  /** The same findings by rule, for a page that is done. */
  groups: z.array(ruleGroupSchema).optional(),
  /** The suggestions of the AI by category, with the ones behind "Show N more", for a page that is done. */
  suggestions: z.array(suggestionListSchema).optional(),
  /**
   * The problems of the last completed run that are not here any more, in the order of their old circle numbers: the
   * screen shows them struck through. They are on the first page of the same template and viewport. Absent when none.
   */
  fixed: z.array(findingSchema).optional(),
});
export type ReportPage = z.infer<typeof reportPageSchema>;

export const reportDataSchema = z.object({
  run: z.object({
    id: runIdSchema,
    projectId: projectIdSchema,
    status: runStatusSchema,
    entry: z.enum(["web", "mcp"]),
    ai: aiModeSchema,
    language: reportLanguageSchema,
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
    /**
     * For a run that is going: whether its process says that it is alive, or has said nothing for too long (an orphan:
     * nobody makes the run any more). Absent for a run that is over.
     */
    liveness: z.enum(["alive", "orphaned"]).optional(),
  }),
  /** The weights in force when the report was built: changing them changes every score, history included. */
  weights: categoryWeightsSchema,
  site: z.object({ score, band: bandSchema.nullable(), pagesAnalyzed: count, pagesTotal: count }),
  /** The pages of the run, then its viewports, in the order of the plan. */
  pages: z.array(reportPageSchema),
  /** The run it was compared with and how many problems are new, still open or fixed; absent when there was none. */
  comparedWith: z
    .object({
      previousRunId: runIdSchema,
      previousStartedAt: z.iso.datetime(),
      new: count,
      stillOpen: count,
      fixed: count,
    })
    .optional(),
  appendix: z.object({
    analyzedCategories: z.array(categorySchema),
    needsReview: count,
    models: z.array(z.string()),
    /** The prompt version of each AI analyzer that asked, by analyzer id. */
    promptVersions: z.record(z.string().min(1), z.string().min(1)).optional(),
    formula: z.object({
      scoreK: z.number(),
      penalty: z.object({ critical: z.number(), medium: z.number(), low: z.number() }),
      repeatStep: z.number(),
      repeatCap: z.number(),
    }),
  }),
});
export type ReportData = z.infer<typeof reportDataSchema>;
