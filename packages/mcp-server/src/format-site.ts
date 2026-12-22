import type {
  AnalysisPlan,
  DiscoveryNote,
  DiscoveryResult,
  Project,
  RunSummary,
} from "@flawdot/core-model";
import type { RedrawFailure } from "@flawdot/kernel";
import {
  ADDRESS_MAX,
  MAX_TEXT,
  NAME_MAX,
  PLACES_LISTED,
  plain,
  plural,
  quote,
  when,
} from "./format.js";

// What the tools of the site say to Claude Code (a search, a stop, a history), as text. Pure functions of their arguments,
// like format.ts, and with the same rule: nothing that comes from a page goes out without `plain` or `quote`.

/** The most pages (and templates) listed: the rest is counted, so a result stays a size that is read. */
const MAX_LISTED = 25;

const TITLE_MAX = 160;
/** How many pages that share a template are named, so that other pages of the template can be chosen. */
const SAMPLES_LISTED = 3;

const pagesText = (count: number | undefined): string =>
  count === undefined ? "some pages" : plural(count, "page", "pages");

// One sentence for each thing that discovery can say, in our words: the message of discovery is not repeated, so what
// the site could put in it never reaches the text.
const NOTE_TEXT: Record<
  DiscoveryNote["code"],
  (count: number | undefined, limit: number) => string
> = {
  robots_disallow: (count) =>
    `The robots.txt of the site disallows ${pagesText(count)} that were found: they are included. Ask the user whether to respect the robots.txt. If yes, call flawdot_discover again with respectRobots: true.`,
  robots_applied: (count) => `The robots.txt was respected: ${pagesText(count)} left out.`,
  entry_error_status: () =>
    "The address answered with an error status, so its links were not followed: check the address.",
  single_page: () =>
    "No sitemap and no links were found: the site is one page, or a single-page app whose links only appear in a browser. Only this page is listed.",
  rendered_links: (count) =>
    `The links of the site are built with JavaScript: ${pagesText(count)} were read in a browser to find them.`,
  login_required: (count) =>
    `${pagesText(count)} asked for a login, so the pages behind it were not found. Ask the user to log in with flawdot_login, then call flawdot_discover again.`,
  templates_unverified: () =>
    "Some pages were grouped by their address only: the structure of their HTML was not checked.",
  templates_capped: (_count, limit) =>
    `There are more templates than the limit of ${plural(limit, "page", "pages")}: the recommended option has the most linked ones.`,
  no_sitemap: () => "The site has no sitemap: its pages were found by following links.",
  sitemap_capped: () => "The sitemap lists more pages than were read.",
  sitemap_other_origin: () => "The sitemap lists pages of another site: they were left out.",
  crawl_capped: () => "The search stopped at its limit of pages to read.",
  pages_unreadable: (count) => `${pagesText(count)} could not be read.`,
  body_truncated: () => "Some pages were too big to read in full.",
};

const minutesText = (minutes: number): string =>
  Number.isInteger(minutes)
    ? plural(minutes, "minute", "minutes")
    : `${minutes.toFixed(1)} minutes`;

/**
 * What an analysis of these pages takes: the pages and screen sizes, the captures, the minutes (never a cost in money),
 * and, when Claude Code answers the AI, how many tasks it may be handed. It is the same sentence whether the user is
 * asked through the client or Claude is told to ask.
 */
export function describeEstimate(
  plan: AnalysisPlan,
  estimate: {
    readonly captures: number;
    readonly minutes: number;
    readonly aiTasks: number | null;
  },
): string {
  const tasks =
    plan.ai.kind === "subscription" && estimate.aiTasks !== null
      ? ` Up to ${plural(estimate.aiTasks, "task", "tasks")} of the AI will be handed to you.`
      : "";
  return `${plural(plan.pages.length, "page", "pages")} at ${plan.viewports.join(", ")}: ${plural(estimate.captures, "capture", "captures")}, about ${minutesText(estimate.minutes)}.${tasks}`;
}

/**
 * What a search of a site found: the notes the user should hear, the options with their captures and time (never a cost
 * in money), the pages of the recommended option with their template, and a page of each template. The pages that are
 * listed are the ones that `flawdot_analyze` takes in `pages`.
 */
export function describeDiscovery(result: DiscoveryResult, limit: number): string {
  const lines = [
    `Site: ${plain(result.origin, ADDRESS_MAX)} · ${plural(result.totalFound, "page", "pages")} found`,
  ];

  const notes = result.notes ?? [];
  if (notes.length > 0) {
    lines.push("", "Notes:");
    for (const note of notes) lines.push(` - ${NOTE_TEXT[note.code](note.count, limit)}`);
  }

  lines.push("", "Options (a capture is a page at one screen size):");
  for (const option of result.options) {
    lines.push(
      ` - ${option.id}: ${plural(option.pages.length, "page", "pages")}, ${plural(option.captures, "capture", "captures")}, about ${minutesText(option.minutes)}${option.isRecommended ? " (recommended)" : ""}`,
    );
  }

  const recommended = result.options.find((option) => option.isRecommended) ?? result.options[0];
  if (recommended !== undefined) {
    lines.push("", `Pages of the ${recommended.id} option:`);
    recommended.pages.slice(0, MAX_LISTED).forEach((page, index) => {
      const size = page.templateSize > 1 ? ` (${String(page.templateSize)} pages)` : "";
      lines.push(
        ` ${String(index + 1)}. ${plain(page.url, ADDRESS_MAX)} · template ${quote(page.templateKey, NAME_MAX)}${size}`,
      );
    });
    const hidden = recommended.pages.length - MAX_LISTED;
    if (hidden > 0) lines.push(` + ${String(hidden)} more not listed here.`);
  }

  if (result.groups.length > 0) {
    lines.push(
      "",
      "Templates (pages that look alike are one template; others of a template can be chosen too):",
    );
    for (const group of result.groups.slice(0, MAX_LISTED)) {
      // The page that stands for the template is listed already, and a page is named once.
      const others = [...new Set(group.samples.filter((sample) => sample !== group.representative))]
        .slice(0, SAMPLES_LISTED)
        .map((sample) => plain(sample, ADDRESS_MAX));
      const also = others.length > 0 ? ` · also ${others.join(", ")}` : "";
      lines.push(
        ` - ${quote(group.templateKey, NAME_MAX)} · ${plural(group.size, "page", "pages")} · ${plain(group.representative, ADDRESS_MAX)}${also}`,
      );
    }
    const hiddenGroups = result.groups.length - MAX_LISTED;
    if (hiddenGroups > 0) lines.push(` + ${String(hiddenGroups)} more templates not listed here.`);
  }

  lines.push(
    "",
    "Choose the pages to analyze, with the user if it is a whole site, then call flawdot_analyze with url and pages (addresses from the lists above).",
  );
  const text = lines.join("\n");
  const cut = "\n… (cut: the result is too long)";
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - cut.length)}${cut}` : text;
}

/**
 * A run that was stopped: what was kept, and, when a task of the AI was waiting for Claude Code, that it is dropped.
 * `summary` is what the run came to, or `undefined` when it could not be saved: then there are no numbers to give.
 */
export function describeCancel(
  runId: string,
  summary: RunSummary | undefined,
  aiTaskWaited: boolean,
): string {
  const lines = [`Analysis stopped · run ${runId}`];
  if (summary === undefined) {
    lines.push(
      "What was captured before the stop is saved. Call flawdot_next with this run id for the result so far.",
    );
  } else {
    const { total, done, failed, notRun } = summary.captures;
    lines.push(
      `Kept: ${String(done)} of ${plural(total, "capture", "captures")} (${String(failed)} failed, ${String(notRun)} not run). What was captured is saved. Call flawdot_next with this run id for the result so far.`,
    );
  }
  if (aiTaskWaited) {
    lines.push(
      "A task for the AI was waiting for you and is dropped: AI off for the rest of this run.",
    );
  }
  return lines.join("\n");
}

const BAND_TEXT = {
  excellent: "excellent",
  good: "good",
  needs_work: "needs work",
  critical: "critical",
} as const;

const RUN_STATUS_TEXT = {
  completed: "completed",
  partial: "finished, some captures failed or were not reached",
  cancelled: "cancelled",
} as const;

/** The sites that were analyzed, and how to look at the runs of one. Their origins are page text: cleaned, never quoted. */
export function describeProjects(projects: readonly Project[]): string {
  if (projects.length === 0) {
    return "No site was analyzed yet. Call flawdot_analyze with the address of a page to start.";
  }
  const lines = ["Sites analyzed with FlawDot:"];
  for (const project of projects.slice(0, MAX_LISTED)) {
    lines.push(
      ` - ${plain(project.origin, ADDRESS_MAX)} · project ${plain(project.id, ADDRESS_MAX)} · since ${project.createdAt.slice(0, 10)}`,
    );
  }
  const hidden = projects.length - MAX_LISTED;
  if (hidden > 0) lines.push(` + ${String(hidden)} more sites not listed here.`);
  lines.push("Call flawdot_history with the url of a site to see its runs.");
  return lines.join("\n");
}

/** The finished runs of a site, newest first as the kernel gives them. */
export function describeHistory(origin: string, runs: readonly RunSummary[]): string {
  const site = plain(origin, ADDRESS_MAX);
  if (runs.length === 0) return `No finished analysis of ${site} is saved yet.`;
  const lines = [`Finished analyses of ${site}, newest first:`];
  for (const run of runs) {
    const { total, done, failed } = run.captures;
    const score =
      run.score === null || run.band === null
        ? "score —"
        : `score ${String(run.score)} (${BAND_TEXT[run.band]})`;
    const review =
      run.needsReview > 0
        ? ` · ${String(run.needsReview)} ${run.needsReview === 1 ? "needs" : "need"} a manual review`
        : "";
    lines.push(
      ` - run ${run.runId} · ${when(run.startedAt)} · ${RUN_STATUS_TEXT[run.status]} · ${score} · ${String(done)} of ${plural(total, "capture", "captures")} done (${String(failed)} failed) · ${plural(run.findings, "problem", "problems")}${review}`,
    );
  }
  lines.push("A run of this session is read with flawdot_next and its run id.");
  return lines.join("\n");
}

/**
 * What a change of the state of a problem did. The state holds for the whole site and for the next analyses. The run was
 * given its new circle numbers and pictures (only this run, or every run of the site that has the problem). A picture that
 * could not be drawn is said with the ref to ask again with: the state is saved all the same.
 */
export function describeStateChange(input: {
  readonly runId: string;
  readonly title: string;
  readonly ref: string;
  readonly action: "ignore" | "reopen";
  readonly scope: "run" | "all";
  readonly redrawFailed: readonly RedrawFailure[];
}): string {
  const title = quote(input.title, TITLE_MAX);
  const lines =
    input.action === "ignore"
      ? [
          `Ignored: ${title} · ref ${input.ref}. It holds for the whole site: it is not counted in the scores, in this run or in the next ones, until it is brought back (flawdot_set_finding_state with action "reopen" and this ref).`,
        ]
      : [
          `Brought back: ${title} · ref ${input.ref}. It counts again for the whole site, in this run and in the next ones.`,
        ];
  lines.push(
    input.scope === "all"
      ? "The circle numbers and the pictures were made again for every run of the whole site that has this problem."
      : `The circle numbers and the picture were made again for this run (${input.runId}); the other runs show the change when they are read.`,
    `Call flawdot_next with run id ${input.runId} for the new numbers and pictures.`,
  );
  if (input.redrawFailed.length > 0) {
    const places = input.redrawFailed
      .slice(0, PLACES_LISTED)
      .map((failure) => `${plain(failure.url, ADDRESS_MAX)} at ${failure.viewport}`)
      .join("; ");
    lines.push(
      `${plural(input.redrawFailed.length, "picture", "pictures")} could not be drawn again (${places}). The change is saved: call again with the same run id, action "${input.action}" and ref ${input.ref} to draw them again.`,
    );
  }
  return lines.join("\n");
}

/** A run saved as running that this server did not start: it cannot be stopped from here. */
export const describeNotStoppable = (runId: string): string =>
  `Run ${runId} is saved as still running, but it is not going in this server (an earlier session started it, or another FlawDot process has it), so this server cannot stop it. Call flawdot_next with this run id for what was captured so far.`;

/** What a run that another process makes (or that nobody makes any more) has, told after the stop. */
export interface StoppedCounts {
  readonly total: number;
  readonly done: number;
  readonly failed: number;
  readonly notRun: number;
}

const keptText = (counts: StoppedCounts): string =>
  `Kept: ${String(counts.done)} of ${plural(counts.total, "capture", "captures")} (${String(counts.failed)} failed, ${String(counts.notRun)} not run). What was captured is saved. Call flawdot_next with this run id for the result so far.`;

/**
 * A run of another process that stopped after the request: the process that makes it ended it as cancelled with what it
 * had captured.
 */
export const describeStoppedElsewhere = (runId: string, counts: StoppedCounts): string =>
  [`Analysis stopped · run ${runId}`, keptText(counts)].join("\n");

/** A run that nobody made any more: it was closed here as cancelled, with the captures it had. */
export const describeClosedOrphan = (runId: string, counts: StoppedCounts): string =>
  [
    `Analysis closed · run ${runId}`,
    "The process that started it stopped, so nobody was making it any more: it is now saved as cancelled.",
    keptText(counts),
  ].join("\n");

/** The request to stop is written, and the process of the run has not ended it yet. */
export const describeStopAsked = (runId: string): string =>
  `A request to stop run ${runId} is written. Another FlawDot process is making it and looks for the request every second: it ends the run as cancelled, keeping what it captured. Call flawdot_next with this run id for the result, or flawdot_cancel again to see if it stopped.`;

/** A run that was already over when it was asked to stop: nothing was touched. */
export const describeAlreadyOver = (runId: string): string =>
  `Run ${runId} was already over: nothing was stopped. Call flawdot_next with this run id for its result.`;
