import {
  CATEGORIES,
  ELEMENT_NAME_MAX,
  EVIDENCE_MAX,
  EXPLANATION_MAX,
  FIX_MAX,
  PRINCIPLE_CODE_MAX,
  PRINCIPLE_LABEL_MAX,
  SELECTOR_MAX,
  TITLE_MAX,
  formatNumbers,
  type ReportData,
  type ReportFinding,
  type ReportPage,
  type RuleGroup,
} from "@flawdot/core-model";
import type { Labels } from "@flawdot/report-view/labels";
import {
  ADDRESS_MAX,
  appendixFacts,
  fixPrompt,
  MAX_PLACES,
  fmt,
  hostOf,
  pageLabel,
  sourceLabel,
  topProblems,
  utcStamp,
} from "@flawdot/report-view/model";
import { pageKey } from "./pictures.js";
import { codeSpan, esc, fence } from "./markdown-text.js";

const MESSAGE_MAX = 300;
const NO_SCORE = "—";

/** One problem as the report tells it: a single finding, or the findings of a rule on the page. */
interface Entry {
  /** The circle numbers as a person writes them. */
  numbers: string;
  title: string;
  /** The findings, in the order of their circles; the first one gives the texts. */
  members: ReportFinding[];
  /** In how many elements of the page the problem is: more than the circles when the rule counts more. */
  elements: number;
}

function entriesOf(page: ReportPage, labels: Labels): Entry[] {
  const byId = new Map(page.findings.map((entry) => [entry.finding.id, entry]));
  const whole = labels.finding.page;
  if (page.groups !== undefined) {
    return page.groups.flatMap((group: RuleGroup) => {
      const members = group.findingIds.flatMap((id) => byId.get(id) ?? []);
      if (members.length === 0) return [];
      const circles = formatNumbers(group.numbers);
      const numbers = group.onPage ? (circles === "" ? whole : `${circles} + ${whole}`) : circles;
      return [{ numbers, title: group.title, members, elements: group.elements }];
    });
  }
  return page.findings.map((member) => ({
    numbers: member.finding.number === null ? whole : String(member.finding.number),
    title: member.finding.title,
    members: [member],
    elements: member.finding.location.kind === "element" ? member.finding.location.count : 1,
  }));
}

const scoreOf = (value: number | null, applicable: boolean, labels: Labels): string =>
  value !== null ? String(value) : applicable ? NO_SCORE : labels.scores.notApplicable;

function pageScores(page: ReportPage, labels: Labels): string[] {
  const total = `**${labels.scores.total}: ${scoreOf(page.score, true, labels)}**${page.band === null ? "" : ` · ${labels.band[page.band]}`}`;
  const categories = CATEGORIES.map(
    (category) =>
      `${labels.category[category]} ${scoreOf(page.categories[category], page.notApplicable?.includes(category) !== true, labels)}`,
  ).join(" · ");
  return [total, "", categories];
}

function entryLines(entry: Entry, labels: Labels): string[] {
  const [head] = entry.members;
  if (head === undefined) return [];
  const { finding } = head;
  const principle = esc(
    finding.principle.code === null
      ? finding.principle.label
      : `${finding.principle.code} · ${finding.principle.label}`,
    PRINCIPLE_CODE_MAX + PRINCIPLE_LABEL_MAX + 3,
  );
  const elements = entry.members.slice(0, MAX_PLACES).map((member) => {
    const { location } = member.finding;
    if (location.kind === "page") return `- **${labels.finding.element}:** ${labels.finding.page}`;
    const circle = member.finding.number === null ? "" : ` (${member.finding.number})`;
    const name = member.name === undefined ? "" : ` ${codeSpan(member.name, ELEMENT_NAME_MAX)}`;
    return `- **${labels.finding.element}:** ${codeSpan(location.selector, SELECTOR_MAX)}${name}${circle}`;
  });
  return [
    `#### ${entry.numbers} · ${esc(entry.title, TITLE_MAX)}`,
    "",
    [
      labels.severity[finding.severity],
      labels.category[finding.category],
      sourceLabel(finding, labels),
      ...(entry.elements > 1 ? [fmt(labels.finding.elements, { n: entry.elements })] : []),
    ].join(" · "),
    "",
    `- **${labels.finding.why}:** ${esc(finding.explanation, EXPLANATION_MAX)}`,
    `- **${labels.finding.fix}:** ${esc(finding.fix, FIX_MAX)}`,
    ...(finding.evidence === null
      ? []
      : [`- **${labels.finding.evidence}:** ${codeSpan(finding.evidence, EVIDENCE_MAX)}`]),
    `- **${labels.finding.principle}:** ${principle}`,
    ...elements,
    ...(entry.members.length > MAX_PLACES
      ? [`- ${fmt(labels.fixPrompt.more, { n: entry.members.length - MAX_PLACES })}`]
      : []),
    "",
  ];
}

function pageLines(
  page: ReportPage,
  labels: Labels,
  pictures: ReadonlyMap<string, string>,
): { lines: string[]; entries: Entry[] } {
  const where = { page: pageLabel(page.url), viewport: labels.viewport[page.viewport] };
  const lines = [
    `## ${codeSpan(where.page, ADDRESS_MAX)} · ${where.viewport}`,
    "",
    codeSpan(page.url, ADDRESS_MAX),
    "",
  ];
  if (page.status !== "done") {
    lines.push(
      page.status === "failed"
        ? fmt(labels.print.failed, { message: codeSpan(page.error?.message ?? "", MESSAGE_MAX) })
        : labels.print.notRun,
      "",
    );
    return { lines, entries: [] };
  }
  const picture = pictures.get(pageKey(page));
  lines.push(
    picture === undefined
      ? labels.markdown.noPicture
      : `![${esc(fmt(labels.print.caption, where), 300)}](${picture})`,
    "",
    ...pageScores(page, labels),
    "",
  );
  const entries = entriesOf(page, labels);
  if (entries.length === 0) {
    lines.push(labels.print.noProblems, "");
    return { lines, entries };
  }
  lines.push(`### ${fmt(labels.markdown.problems, { n: entries.length })}`, "");
  for (const entry of entries) lines.push(...entryLines(entry, labels));
  return { lines, entries };
}

function appendixLines(report: ReportData, labels: Labels): string[] {
  const text = labels.print;
  const facts = appendixFacts(report);
  const names = (categories: readonly (keyof Labels["category"])[]): string =>
    categories.map((category) => labels.category[category]).join(", ");
  return [
    `## ${text.appendixTitle}`,
    "",
    `### ${text.weightsTitle}`,
    "",
    ...facts.weights.map(
      (weight) =>
        `- ${fmt(text.weightLine, { category: labels.category[weight.category], pct: weight.percent })}`,
    ),
    "",
    `### ${text.formulaTitle}`,
    "",
    fmt(text.formulaScore, { k: facts.formula.scoreK }),
    "",
    fmt(text.formulaPenalty, facts.formula.penalty),
    "",
    fmt(text.formulaRepeat, {
      step: facts.formula.repeatStepPercent,
      cap: facts.formula.repeatCap,
    }),
    "",
    text.formulaTotal,
    "",
    `### ${text.sourcesTitle}`,
    "",
    text.sourceRule,
    "",
    ...(facts.ai === "none"
      ? [text.aiNone, ""]
      : [
          text.sourceAi,
          "",
          ...(facts.models.length === 0
            ? []
            : [esc(fmt(text.aiModels, { models: facts.models.join(", ") }), 400), ""]),
        ]),
    ...(facts.promptVersions.length === 0
      ? []
      : [
          esc(
            fmt(text.promptVersions, {
              versions: facts.promptVersions.map((v) => `${v.analyzer} ${v.version}`).join(", "),
            }),
            400,
          ),
          "",
        ]),
    ...(facts.needsReview === 0 ? [] : [fmt(text.needsReview, { n: facts.needsReview }), ""]),
    ...(facts.analyzedCategories.length === 0
      ? []
      : [fmt(text.analyzedCategories, { categories: names(facts.analyzedCategories) }), ""]),
    ...(facts.notAnalyzed.length === 0
      ? []
      : [fmt(text.notAnalyzedCategories, { categories: names(facts.notAnalyzed) }), ""]),
    text.dashMeaning,
    "",
    text.naMeaning,
    "",
  ];
}

/**
 * The Markdown report of a report that was stripped for print: what the PDF says, in text, and at the end a prompt for an
 * AI assistant for each problem. `pictures` maps a page at a viewport to the file name of its picture, beside the
 * document. Text that comes from a page or from an AI goes through `markdown-text`, and nowhere else in this file is a
 * character of Markdown written around it.
 */
export function renderMarkdown(
  report: ReportData,
  labels: Labels,
  pictures: ReadonlyMap<string, string>,
): string {
  const text = labels.print;
  const host = hostOf(report);
  const lines: string[] = [
    `# ${esc(fmt(text.coverTitle, { site: host }), 300)}`,
    "",
    fmt(text.generated, { date: utcStamp(report.run.finishedAt ?? report.run.startedAt) }),
    "",
    `**${labels.scores.total}: ${scoreOf(report.site.score, true, labels)}**${report.site.band === null ? "" : ` · ${labels.band[report.site.band]}`}`,
    "",
    fmt(text.analyzed, { n: report.site.pagesAnalyzed, total: report.site.pagesTotal }),
    "",
    `## ${text.topTitle}`,
    "",
  ];
  const top = topProblems(report);
  if (top.length === 0) lines.push(text.topNone, "");
  top.forEach((problem, index) => {
    const { finding } = problem;
    const place = {
      page: codeSpan(pageLabel(problem.pageUrl), ADDRESS_MAX),
      viewport: labels.viewport[problem.viewport],
    };
    const where =
      finding.number === null
        ? fmt(text.topWherePage, place)
        : fmt(text.topWhere, { ...place, n: finding.number });
    const name = problem.name === undefined ? "" : ` ${codeSpan(problem.name, ELEMENT_NAME_MAX)}`;
    const also = problem.alsoOn === 0 ? "" : ` · ${fmt(text.alsoOn, { n: problem.alsoOn })}`;
    lines.push(
      `${index + 1}. **${esc(finding.title, TITLE_MAX)}** · ${labels.severity[finding.severity]} · ${labels.category[finding.category]} · ${sourceLabel(finding, labels)}`,
      `   ${where}${name}${also}`,
    );
  });
  if (top.length > 0) lines.push("");

  const prompts: { entry: Entry; page: ReportPage }[] = [];
  for (const page of report.pages) {
    const { lines: section, entries } = pageLines(page, labels, pictures);
    lines.push(...section);
    for (const entry of entries) prompts.push({ entry, page });
  }

  lines.push(...appendixLines(report, labels));

  lines.push(`## ${labels.markdown.promptTitle}`, "", labels.markdown.promptNote, "");
  for (const { entry, page } of prompts) {
    lines.push(
      `### ${entry.numbers} · ${esc(entry.title, TITLE_MAX)}`,
      "",
      fence(
        fixPrompt(entry.members, { url: page.url, viewport: page.viewport }, labels, {
          elements: entry.elements,
        }),
      ),
      "",
    );
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
