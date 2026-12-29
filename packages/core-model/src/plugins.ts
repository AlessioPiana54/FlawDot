import type { AiAnalysisRequest, AiAnalyzerId, AiFulfillment } from "./ai-request.js";
import type {
  AiMode,
  AiTier,
  Box,
  Capture,
  Category,
  PageTarget,
  ReportLanguage,
  Viewport,
  ViewportName,
} from "./domain.js";
import type { FindingDraft } from "./finding.js";
import type { ProjectId, RunId } from "./ids.js";
import type { ReportData } from "./report.js";
import type { AbortSignalLike } from "./ports.js";
import type { CaptureLimits } from "./settings.js";

// The plugins of the kernel (ADR-0001): small interfaces that other modules implement and the kernel uses.
// Only what some spec asks for is here; the module that owns a plugin adds its own fields later, as optional.

/**
 * The live page of a capture, which the rule analyzers (axe) need open. What `page` is belongs to the capture
 * module (a Playwright page) and is visible only to the modules that depend on it, so here it is `unknown`.
 */
export interface LivePage {
  readonly page: unknown;
  /**
   * The box of an element, in CSS pixels of the whole page, or null if nothing is there (no match, a selector that is
   * not valid, a closed shadow root, an iframe that is gone). A string is a selector of the page; the first element
   * it matches is measured. A path is for an element that a selector of the page cannot reach: see `ElementPath`.
   * A string with a separator (`#host >>> #button`, see `parseSelectorPath`) is read as the path that it stands for.
   */
  boxOf(target: string | ElementPath): Promise<Box | null>;
}

/**
 * The way to an element that is in an iframe or in a shadow root, in the form axe gives it. Each step is a selector in
 * the document where the walk is: the page first, then the document of the iframe the step before named. A step that is
 * a list is a walk through shadow roots: the selector of a host, then a selector inside its shadow root, and so on.
 * `["iframe", "#field"]` is `#field` inside the `iframe` of the page; `[["#host", "#button"]]` is `#button` inside the
 * shadow root of `#host`.
 */
export type ElementPath = readonly (string | readonly string[])[];

export interface CaptureContext {
  runId: RunId;
  projectId: ProjectId;
  limits: CaptureLimits;
}

export interface AnalyzerContext {
  language: ReportLanguage;
  livePage: LivePage;
}

/**
 * Where a discovery is, for a screen that waits for it. `pages`: the address, the sitemaps and the links in the text.
 * `browser`: a page is drawn in a browser to read the links that a script builds (`done` of at most `total` reads).
 * `templates`: the pages are grouped by the structure of their markup.
 */
export type DiscoverProgress =
  | { readonly step: "pages" }
  | { readonly step: "browser"; readonly done: number; readonly total: number }
  | { readonly step: "templates" };

export interface DiscoverOptions {
  coverage: "page" | "site";
  viewports: readonly ViewportName[];
  ai: AiMode;
  /** How many pages at most (default 20). */
  limit: number;
  /**
   * Whether to leave out the pages that the `robots.txt` of the site disallows. Off by default: FlawDot looks at the site of
   * whoever runs it, and a development site often disallows everything. When it is off and the file disallows some of
   * the pages found, the result says how many (`robots_disallow`), so the screen can ask and look again with it on.
   */
  respectRobots?: boolean;
  /**
   * When the sitemaps already give `limit` pages, only the entry counts for the links to a page, so the page that stands
   * for a template is chosen by little. With this, the first 20 pages that the entry leads to are downloaded to count
   * who links to whom. Off by default: it costs up to 20 requests.
   */
  countInLinks?: boolean;
  /** Told where the discovery is, as it goes. It must not throw and must not wait: it only records. */
  onProgress?: (progress: DiscoverProgress) => void;
}

/**
 * Something about what discovery found that the user should know. The message is English and never carries a path or a
 * query of the site; `count` is the number of pages it is about, when it is about some.
 */
export interface DiscoveryNote {
  code:
    | "no_sitemap"
    | "single_page"
    | "sitemap_capped"
    | "sitemap_other_origin"
    | "crawl_capped"
    | "pages_unreadable"
    | "entry_error_status"
    | "body_truncated"
    | "robots_disallow"
    | "robots_applied"
    /** Some templates were not checked by their structure (the search reads a limited number of pages for it). */
    | "templates_unverified"
    /** There are more templates than the limit of pages: the recommended option has the most linked ones only. */
    | "templates_capped"
    /** The links of the site are built with JavaScript: this many pages were read in a browser to find them. */
    | "rendered_links"
    /** This many pages asked for a login while the browser read them (also a login that shows up after the page loads). */
    | "login_required";
  message: string;
  count?: number;
}

/** What discovery found, and the options (with time and cost) the user can choose from, the recommended one first. */
export interface DiscoveryResult {
  origin: string;
  totalFound: number;
  /** Things to tell the user about the search (no sitemap, a single-page app, a robots.txt that disallows pages). */
  notes?: DiscoveryNote[];
  groups: Array<{ templateKey: string; size: number; representative: string; samples: string[] }>;
  options: Array<{
    id: "recommended" | "all" | "single";
    isRecommended: boolean;
    pages: PageTarget[];
    captures: number;
    minutes: number;
    costUsd: number | null;
  }>;
}

/**
 * Where pages come from. v1 has only the `url` input. It is one interface made of two halves: the capture module
 * implements `Pick<InputPlugin, "capture">` and the discovery module `Pick<InputPlugin, "discover">`, and the
 * composition root joins them.
 */
export interface InputPlugin {
  id: "url";
  discover(input: string, opts: DiscoverOptions, signal: AbortSignalLike): Promise<DiscoveryResult>;
  /**
   * `onLive`, when given, runs after the screenshots and before the browser context is closed, with the page still
   * open: that is when the rule analyzers run. It also gets the finished capture, because axe needs its elements
   * to place a selector on a mark, and `capture()` has not returned yet.
   */
  capture(
    target: PageTarget,
    viewport: Viewport,
    ctx: CaptureContext,
    signal: AbortSignalLike,
    onLive?: (live: LivePage, capture: Capture) => Promise<void>,
  ): Promise<Capture>;
}

/**
 * What a rule analyzer found on one page and viewport. `needsReview` counts the places where the engine could not
 * decide and a person has to look (axe "incomplete", counted in elements). They are never findings and never count
 * in a score: the kernel adds the numbers of a run up for the appendix of the report.
 */
export interface RuleAnalysis {
  drafts: FindingDraft[];
  needsReview: number;
  /**
   * Every mark that each rule found, also the ones that did not become a finding (a rule has findings for its first
   * 10 marks only). The kernel uses it to tell that a suggestion of the AI on such a mark says what the rule said.
   * Optional: an analyzer that does not give it is read as having no more than its findings.
   */
  offenders?: readonly RuleOffenders[];
}

/** The marks on which one rule of the engine found an offending element. */
export interface RuleOffenders {
  ruleId: string;
  marks: readonly number[];
}

/** Finds problems with a deterministic engine. Its findings are "Verified". */
export interface RuleAnalyzer {
  kind: "rule";
  id: "accessibility-wcag";
  category: Category;
  analyze(capture: Capture, ctx: AnalyzerContext, signal: AbortSignalLike): Promise<RuleAnalysis>;
}

/**
 * Finds problems with an AI, but never calls the AI itself: it builds the requests and reads the answers, and an
 * `AiFulfiller` does the asking. Its findings are "AI suggestions".
 */
export interface AiAnalyzer {
  kind: "ai";
  id: AiAnalyzerId;
  category: Category;
  /**
   * The rule keys the analyzer asks the AI to use, in lowercase and without the `other:` prefix. The kernel hands them
   * to `toDrafts` as `allowedRuleKeys`; a key outside this set becomes `other:<slug>`.
   */
  readonly ruleKeys: ReadonlySet<string>;
  /** One request per tile of the page. */
  buildRequests(capture: Capture, language: ReportLanguage): AiAnalysisRequest[];
  /**
   * Joins the drafts of the tiles of one page into one list, in tile order: the same element and the same rule seen
   * in two overlapping tiles is one problem, so only the draft with the highest confidence stays (the earlier tile on
   * a tie). The kernel calls it with the drafts that `toDrafts` returned for each tile, before numbering. It lives on
   * the analyzer because the kernel may not import a plugin package (A1).
   */
  mergeTileDrafts(perTile: readonly (readonly FindingDraft[])[]): FindingDraft[];
  // There is no method for reading the answers: the shared `toDrafts` does it for every analyzer, and the kernel
  // calls it with the `category` and the `ruleKeys` that the analyzer states.
}

export type AnalyzerPlugin = RuleAnalyzer | AiAnalyzer;

/**
 * Who answers an AI request: the user's key (`byok`), Claude Code (`subscription`) or nobody (`none`). The kernel
 * uses only this port. `none` gives back `'not_analyzed'`, and the category then has no score ("—").
 */
export interface AiFulfiller {
  mode: AiMode["kind"];
  fulfill(
    request: AiAnalysisRequest,
    signal: AbortSignalLike,
  ): Promise<AiFulfillment | "not_analyzed">;
}

/** An estimate in tokens and in US dollars of the cost billed to the API key of the user. */
export interface CostEstimate {
  inputTokens: number;
  outputTokens: number;
  usd: number;
}

/** Talks to a model. `fake` answers from saved fixtures, so the tests cost nothing. */
export interface AiProvider {
  id: "claude" | "fake";
  /** It counts tokens through the API, so it is asynchronous. */
  estimate(requests: readonly AiAnalysisRequest[], tier: AiTier): Promise<CostEstimate>;
  run(request: AiAnalysisRequest, tier: AiTier, signal: AbortSignalLike): Promise<AiFulfillment>;
}

/** What to export. Without a page, the exporter takes every page of the report that it can. */
export interface ExportOptions {
  /** Only this page at this viewport. */
  page?: { url: string; viewport: ViewportName };
}

/** A file that an export wrote, with its path in the exports folder of the run. */
export interface ExportedFile {
  path: string;
  mediaType: string;
}

/** A page that an export could not give a file for, and why. */
export interface SkippedPage {
  url: string;
  viewport: ViewportName;
  reason: "failed" | "not_run" | "no_picture";
}

export interface ExportResult {
  /** The files that were written, the main one first (the document, then the pictures). */
  files: ExportedFile[];
  /** The pages that have no picture or no result, when the export is made of pictures. */
  skipped?: SkippedPage[];
}

/** Turns the report of a run into a file for a person: the picture, the document, the PDF. One exporter for each format. */
export interface ExporterPlugin {
  id: "png" | "pdf" | "markdown";
  export(report: ReportData, options?: ExportOptions): Promise<ExportResult>;
}
