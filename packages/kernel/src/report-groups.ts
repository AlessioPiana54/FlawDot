import {
  CATEGORIES,
  SEVERITIES,
  type Category,
  type ReportFinding,
  type RuleGroup,
  type Severity,
  type SuggestionList,
} from "@flawdot/core-model";

/** How many suggestions of the AI of one category are shown; the others are behind "Show N more" (CLAUDE.md, §2). */
export const AI_SHOWN_PER_CATEGORY = 10;

const severityRank = (severity: Severity): number => SEVERITIES.indexOf(severity);

/** A number that may be missing: the ones with no number (a problem of the whole page) come last. */
const byNumber = (a: number | null, b: number | null): number =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b;

/**
 * Which suggestions of the AI are shown and which are folded, for each category that has any. Each AI analyzer has one
 * category, so "ten for each analyzer" is "ten for each category". They are put in order by severity, then by how sure
 * the AI is, then by circle number, so that what is folded is the least important. A finding of a rule is never folded,
 * and an ignored one is not in a list. Everything stays numbered and in the score: this only says what is behind the link.
 */
export function suggestionLists(entries: readonly ReportFinding[]): SuggestionList[] {
  return CATEGORIES.flatMap((category: Category): SuggestionList[] => {
    const suggestions = entries
      .filter(
        ({ finding, ignored }) =>
          !ignored && finding.source.kind === "ai" && finding.category === category,
      )
      .map(({ finding }) => finding)
      .sort(
        (a, b) =>
          severityRank(a.severity) - severityRank(b.severity) ||
          (b.source.kind === "ai" ? b.source.confidence : 0) -
            (a.source.kind === "ai" ? a.source.confidence : 0) ||
          byNumber(a.number, b.number) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    if (suggestions.length === 0) return [];
    const ids = suggestions.map((finding) => finding.id);
    return [
      {
        category,
        shown: ids.slice(0, AI_SHOWN_PER_CATEGORY),
        more: ids.slice(AI_SHOWN_PER_CATEGORY),
      },
    ];
  });
}

/**
 * The findings of a page by rule, for the text that says "Image has no text alternative, 33 elements, circles 3-8 and
 * 10" once instead of once for each circle. A rule of axe and a suggestion of the AI that share a key are two groups.
 * The ignored findings are left out. The groups come by severity, then by their first circle.
 */
export function groupByRule(entries: readonly ReportFinding[]): RuleGroup[] {
  const members = new Map<string, ReportFinding["finding"][]>();
  for (const { finding, ignored } of entries) {
    if (ignored) continue;
    const key = JSON.stringify([finding.category, finding.ruleKey, finding.source.kind]);
    members.set(key, [...(members.get(key) ?? []), finding]);
  }

  const groups = [...members.values()].flatMap(
    (findings): (RuleGroup & { first: number | null })[] => {
      const [head] = findings;
      if (head === undefined) return []; // a group is made from a finding, so this does not happen
      const numbers = [
        ...new Set(
          findings.flatMap((finding) => (finding.number === null ? [] : [finding.number])),
        ),
      ].sort((a, b) => a - b);
      const counts = findings.map((finding) =>
        finding.location.kind === "element" ? finding.location.count : 1,
      );
      return [
        {
          ruleKey: head.ruleKey,
          category: head.category,
          severity: findings.reduce(
            (worst, finding) =>
              severityRank(finding.severity) < severityRank(worst) ? finding.severity : worst,
            head.severity,
          ),
          source: head.source.kind,
          title: head.title,
          // axe counts the elements beyond the ones that have a circle; the AI has one finding for each element.
          elements: Math.max(findings.length, ...counts),
          numbers,
          onPage: findings.some((finding) => finding.location.kind === "page"),
          findingIds: findings.map((finding) => finding.id),
          first: numbers[0] ?? null,
        },
      ];
    },
  );

  return groups
    .sort(
      (a, b) =>
        severityRank(a.severity) - severityRank(b.severity) ||
        byNumber(a.first, b.first) ||
        (a.ruleKey < b.ruleKey ? -1 : a.ruleKey > b.ruleKey ? 1 : 0),
    )
    .map(({ first: _first, ...group }) => group);
}
