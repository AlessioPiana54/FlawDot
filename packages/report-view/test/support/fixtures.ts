import {
  findingSchema,
  reportPageSchema,
  type Category,
  type Finding,
  type ReportFinding,
  type ReportPage,
  type Severity,
} from "@flawdot/core-model";

const BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** A valid ULID that is different for each seed (up to 1024). */
const ulid = (n: number): string =>
  `${"0".repeat(24)}${BASE32[Math.floor(n / 32) % 32] ?? "0"}${BASE32[n % 32] ?? "0"}`;

export const PAGE_URL = "https://example.com/page";
const RUN_ID = "01HZZZZZZZZZZZZZZZZZZZZZZZ";

export interface FindingOptions {
  /** Makes the id and the selector; the circle number is `number` unless it is `null` (an ignored or page problem). */
  seed?: number;
  number?: number | null;
  box?: readonly [x: number, y: number, width: number, height: number];
  category?: Category;
  title?: string;
  explanation?: string;
  fix?: string;
  evidence?: string | null;
  page?: boolean;
  ai?: number;
  selector?: string;
  count?: number;
}

/** A valid finding. By default a rule finding on the element at `box`, with the circle `number`. */
export function finding(
  number: number | null,
  severity: Severity,
  options: FindingOptions = {},
): Finding {
  const seed = options.seed ?? number ?? 999;
  const [x, y, width, height] = options.box ?? [100 + seed * 7, 100 + seed * 11, 120, 40];
  const isPage = options.page === true;
  return findingSchema.parse({
    category: options.category ?? "accessibility",
    severity,
    ruleKey: "color-contrast",
    title: options.title ?? `Title ${String(seed)}`,
    explanation: options.explanation ?? "Why it matters",
    fix: options.fix ?? "How to fix it",
    evidence: options.evidence === undefined ? null : options.evidence,
    principle: { code: "WCAG 1.4.3", label: "Contrast (Minimum)" },
    source:
      options.ai === undefined
        ? { kind: "rule", engine: "axe-core", ruleId: "color-contrast" }
        : { kind: "ai", confidence: options.ai, model: "claude-sonnet-5-5" },
    location: isPage
      ? { kind: "page" }
      : {
          kind: "element",
          mark: seed,
          selector: options.selector ?? `#e${String(seed)}`,
          box: { x, y, width, height },
          count: options.count ?? 1,
        },
    id: ulid(seed),
    runId: RUN_ID,
    pageUrl: PAGE_URL,
    templateKey: "/page",
    viewport: "desktop",
    number: isPage ? null : number,
    fingerprint: "a".repeat(64),
    language: "en",
  });
}

export const item = (found: Finding, extra: Partial<ReportFinding> = {}): ReportFinding => ({
  finding: found,
  ignored: false,
  ...extra,
});

/** A page of a report that is done: a 1440 x 900 screenshot at the density of 1. */
export function page(items: readonly ReportFinding[], extra: Partial<ReportPage> = {}): ReportPage {
  return reportPageSchema.parse({
    url: PAGE_URL,
    templateKey: "/page",
    templateSize: 1,
    viewport: "desktop",
    status: "done",
    error: null,
    screenshot: { path: "/runs/r/screenshot.png", width: 1440, height: 900 },
    annotatedPath: "/runs/r/annotated.png",
    categories: { ui: 80, ux: 70, accessibility: 60, conversion: null },
    score: 70,
    band: "needs_work",
    findings: items,
    ...extra,
  });
}
