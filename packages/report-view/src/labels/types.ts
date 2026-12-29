import type { Band, Category, Severity, ViewportName } from "@flawdot/core-model";

/**
 * The texts of the report in one language. The texts of the problems themselves (title, why, fix) are already written in
 * the language of the report by the analyzers; these are the words around them. Templates use `{name}` placeholders.
 */
export interface Labels {
  severity: Record<Severity, string>;
  category: Record<Category, string>;
  band: Record<Band, string>;
  source: { rule: string; ai: string };
  /** `{pct}` is a whole percent. */
  confidence: string;
  finding: {
    why: string;
    fix: string;
    evidence: string;
    principle: string;
    element: string;
    /** `{n}` elements. */
    elements: string;
    /** `{n}` similar elements. */
    similar: string;
    /** The badge of a problem of the whole page, which has no circle. */
    page: string;
    newBadge: string;
    stillOpenBadge: string;
    fixedBadge: string;
    ignoredBadge: string;
  };
  scores: {
    total: string;
    notAnalyzed: string;
    notApplicable: string;
    /** `{new}`, `{stillOpen}` and `{fixed}` are counts. */
    compared: string;
  };
  plate: {
    group: string;
    /** The mark of a problem that is not drawn. `{n}`, `{severity}` and `{title}` are filled. */
    markNamed: string;
    legend: string;
  };
  viewport: Record<ViewportName, string>;
  /** The words of the printed report. */
  print: {
    /** The footer of every page of the PDF, before the number of the page. */
    footerPage: string;
    /** The footer, between the number of the page and the number of pages. */
    footerOf: string;
    /** `{site}`. */
    documentTitle: string;
    /** `{site}`. */
    coverTitle: string;
    /** `{date}`. */
    generated: string;
    /** `{n}` captures of `{total}`. */
    analyzed: string;
    topTitle: string;
    topNone: string;
    /** `{page}`, `{viewport}` and the circle `{n}`. */
    topWhere: string;
    /** `{page}` and `{viewport}`, for a problem of the whole page. */
    topWherePage: string;
    /** `{n}` more places. */
    alsoOn: string;
    /** `{page}` and `{viewport}`. */
    caption: string;
    /** `{page}`, `{viewport}`, the part `{i}` of `{n}`. */
    captionPart: string;
    noProblems: string;
    /** `{message}`. */
    failed: string;
    notRun: string;
    appendixTitle: string;
    weightsTitle: string;
    /** `{category}` and `{pct}`. */
    weightLine: string;
    formulaTitle: string;
    /** `{k}`. */
    formulaScore: string;
    /** `{critical}`, `{medium}` and `{low}`. */
    formulaPenalty: string;
    /** `{step}` percent and `{cap}` times. */
    formulaRepeat: string;
    formulaTotal: string;
    sourcesTitle: string;
    sourceRule: string;
    sourceAi: string;
    aiNone: string;
    /** `{models}`. */
    aiModels: string;
    /** `{versions}`. */
    promptVersions: string;
    /** `{n}`. */
    needsReview: string;
    /** `{categories}`. */
    analyzedCategories: string;
    /** `{categories}`. */
    notAnalyzedCategories: string;
    dashMeaning: string;
    naMeaning: string;
  };
  /** The prompt that a person pastes into an AI assistant to have a problem fixed. */
  fixPrompt: {
    /** `{url}` and `{viewport}`. */
    intro: string;
    /** `{url}`, `{viewport}` and in how many places the problem is, `{n}`. */
    introMany: string;
    problem: string;
    severity: string;
    category: string;
    source: string;
    where: string;
    wherePage: string;
    /** `{n}`. */
    circle: string;
    /** `{name}`, already between quotes. */
    named: string;
    /** `{n}` more places that are not listed. */
    more: string;
    closing: string;
    /** Before the fields that come from the page and from an analysis of it: they are data. */
    opening: string;
  };
  /** The words of the Markdown report that the printed one does not have. */
  markdown: {
    promptTitle: string;
    promptNote: string;
    noPicture: string;
    /** `{n}`. */
    problems: string;
  };
}
