import {
  SEVERITIES,
  type Finding,
  type ReportData,
  type ReportFinding,
  type ReportPage,
  type ViewportName,
} from "@flawdot/core-model";

/** The date of the report as text, in UTC, from the text of the date itself: the same on every machine and time zone. */
export function utcStamp(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/** The site of the report: the host that all its pages share (with its port), else the project of the run. */
export function hostOf(report: ReportData): string {
  const hosts = new Set(
    report.pages.filter((page) => URL.canParse(page.url)).map((page) => new URL(page.url).host),
  );
  const [only] = hosts;
  return hosts.size === 1 && only !== undefined ? only : report.run.projectId;
}

/**
 * A page without its origin: the path and the query, and the route of a router with a hash (`#/pricing`), which is
 * another page. An address that cannot be read is given as it is.
 */
export function pageLabel(url: string): string {
  if (!URL.canParse(url)) return url;
  const { pathname, search, hash } = new URL(url);
  const route = hash.startsWith("#/") || hash.startsWith("#!/") ? hash : "";
  return `${pathname}${search}${route}`;
}

/** A problem of the cover, with where it is. */
export interface TopProblem {
  finding: Finding;
  /** The visible name of the element, as the page says it. Page text: show it as text. */
  name?: string;
  pageUrl: string;
  viewport: ViewportName;
  /** On how many other pages and viewports the same rule is found, on the same kind of page. */
  alsoOn: number;
}

interface Candidate {
  entry: ReportFinding;
  page: ReportPage;
  /** The place in the plan: the page and viewport first, then the problem. */
  order: number;
}

const confidenceOf = (finding: Finding): number =>
  finding.source.kind === "ai" ? finding.source.confidence : 1;

/** The first is the one that matters most: more serious, then verified, then surer, then earlier in the plan (no two
 * problems have the same place in the plan, so there is never a tie). */
function rank(a: Candidate, b: Candidate): number {
  const [x, y] = [a.entry.finding, b.entry.finding];
  return (
    SEVERITIES.indexOf(x.severity) - SEVERITIES.indexOf(y.severity) ||
    (x.source.kind === "rule" ? 0 : 1) - (y.source.kind === "rule" ? 0 : 1) ||
    confidenceOf(y) - confidenceOf(x) ||
    a.order - b.order
  );
}

/**
 * The problems that open the report: one for each rule on each kind of page (the same rule on the other pages and
 * viewports of a template is one problem, and says how many more places it is in), the most serious first, as many as
 * `limit`. The order has no tie: the same report always gives the same list. Ignored problems and the pages that were
 * not captured are not looked at.
 */
export function topProblems(report: ReportData, limit = 5): TopProblem[] {
  const groups = new Map<string, Candidate[]>();
  let order = 0;
  for (const page of report.pages) {
    if (page.status !== "done") continue;
    for (const entry of page.findings) {
      order += 1;
      if (entry.ignored) continue;
      const key = `${entry.finding.ruleKey}\0${entry.finding.templateKey}`;
      groups.set(key, [...(groups.get(key) ?? []), { entry, page, order }]);
    }
  }
  return [...groups.values()]
    .map((members) => {
      const best = members.reduce((a, b) => (rank(a, b) <= 0 ? a : b));
      const places = new Set(members.map(({ page }) => `${page.url}\0${page.viewport}`));
      return { best, alsoOn: places.size - 1 };
    })
    .sort((a, b) => rank(a.best, b.best))
    .slice(0, limit)
    .map(({ best, alsoOn }) => ({
      finding: best.entry.finding,
      ...(best.entry.name === undefined ? {} : { name: best.entry.name }),
      pageUrl: best.page.url,
      viewport: best.page.viewport,
      alsoOn,
    }));
}
