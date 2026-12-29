import {
  ELEMENT_NAME_MAX,
  EVIDENCE_MAX,
  EXPLANATION_MAX,
  FIX_MAX,
  FlawDotError,
  PRINCIPLE_CODE_MAX,
  PRINCIPLE_LABEL_MAX,
  TITLE_MAX,
  cleanText,
  quoteText,
  selectorTail,
  type ReportFinding,
  type ViewportName,
} from "@flawdot/core-model";
import { fmt } from "../format.js";
import type { Labels } from "../labels/index.js";
import { sourceLabel } from "../source-label.js";

/** The most places that a prompt lists: the rule and the fix are the same for all of them, and the rest can be searched. */
export const MAX_PLACES = 10;
export const ADDRESS_MAX = 2048;
const SELECTOR_TAIL_MAX = 80;
const SELECTOR_QUOTED_MAX = 88;

export interface PromptPlace {
  url: string;
  viewport: ViewportName;
}

const placeOf = (entry: ReportFinding, labels: Labels): string => {
  const { location } = entry.finding;
  if (location.kind === "page") return `- ${labels.fixPrompt.wherePage}`;
  const circle =
    entry.finding.number === null
      ? ""
      : ` (${fmt(labels.fixPrompt.circle, { n: entry.finding.number })})`;
  const named =
    entry.name === undefined
      ? ""
      : `, ${fmt(labels.fixPrompt.named, { name: quoteText(entry.name, ELEMENT_NAME_MAX) })}`;
  return `- ${quoteText(selectorTail(location.selector, SELECTOR_TAIL_MAX), SELECTOR_QUOTED_MAX)}${circle}${named}`;
};

/**
 * The prompt for an AI assistant to fix a problem: what it is, where, why it matters and how to fix it. A problem that a
 * rule finds in several places is one prompt: `members` are those problems in the order of their circles, and the first
 * one gives the texts. Everything that comes from the page or from an AI is cleaned to one line and cut to the length that
 * the report allows, and the selector, the name and the evidence are put between quotes, so nothing in them can start a
 * line of the prompt or be taken for an instruction. The screen and the Markdown report both write the prompt with this.
 */
export function fixPrompt(
  members: readonly ReportFinding[],
  place: PromptPlace,
  labels: Labels,
  options: { elements?: number } = {},
): string {
  const [head] = members;
  if (head === undefined) throw new FlawDotError("INVALID_INPUT", "A prompt needs a problem");
  const { finding } = head;
  const text = labels.fixPrompt;
  const places =
    options.elements ??
    members.reduce(
      (sum, entry) =>
        sum + (entry.finding.location.kind === "element" ? entry.finding.location.count : 0),
      0,
    );
  const where = {
    url: cleanText(place.url, ADDRESS_MAX),
    viewport: labels.viewport[place.viewport],
  };
  const principle =
    finding.principle.code === null
      ? cleanText(finding.principle.label, PRINCIPLE_LABEL_MAX)
      : `${cleanText(finding.principle.code, PRINCIPLE_CODE_MAX)} · ${cleanText(finding.principle.label, PRINCIPLE_LABEL_MAX)}`;
  const listed = members.slice(0, MAX_PLACES);

  return [
    places > 1 ? fmt(text.introMany, { ...where, n: places }) : fmt(text.intro, where),
    text.opening,
    "",
    `${text.problem}: ${cleanText(finding.title, TITLE_MAX)}`,
    `${text.severity}: ${labels.severity[finding.severity]}`,
    `${text.category}: ${labels.category[finding.category]}`,
    `${text.source}: ${sourceLabel(finding, labels)}`,
    `${labels.finding.why}: ${cleanText(finding.explanation, EXPLANATION_MAX)}`,
    `${labels.finding.fix}: ${cleanText(finding.fix, FIX_MAX)}`,
    `${labels.finding.principle}: ${principle}`,
    ...(finding.evidence === null
      ? []
      : [`${labels.finding.evidence}: ${quoteText(finding.evidence, EVIDENCE_MAX)}`]),
    `${text.where}:`,
    ...listed.map((entry) => placeOf(entry, labels)),
    ...(members.length > MAX_PLACES
      ? [`- ${fmt(text.more, { n: members.length - MAX_PLACES })}`]
      : []),
    "",
    text.closing,
  ].join("\n");
}
