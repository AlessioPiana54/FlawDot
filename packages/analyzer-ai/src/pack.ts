import {
  MAX_AI_FINDINGS,
  MIN_AI_CONFIDENCE,
  type AiAnalyzerId,
  type Category,
  type ReportLanguage,
} from "@flawdot/core-model";

// A prompt pack is the written instruction for one AI analyzer: the same text for the web app and for Claude Code,
// so the two cannot disagree (SPEC-analyzer-ai). It is written in `packs/<id>.md`, turned into `pack.generated.ts`
// by `pnpm --filter @flawdot/analyzer-ai build:packs`, and never read from disk at run time.

/** One kind of problem the analyzer may report. The key is the closed list; the labels are for the report. */
export interface RuleKeySpec {
  /** Lowercase, words joined by hyphens, never starting with `other`. Changing one changes fingerprints. */
  readonly key: string;
  readonly label: Readonly<Record<ReportLanguage, string>>;
}

export interface PromptPack {
  readonly id: AiAnalyzerId;
  readonly category: Category;
  /** A whole number, written by hand. It goes up with every change of meaning (see the README). */
  readonly version: string;
  /** The instructions in English, with `{{MAX_FINDINGS}}` and `{{MIN_CONFIDENCE}}` still to fill in. */
  readonly template: string;
  readonly ruleKeys: readonly RuleKeySpec[];
}

const LANGUAGE_NAMES: Readonly<Record<ReportLanguage, string>> = { en: "English", it: "Italian" };

/** The `promptVersion` of a request: it changes when the pack changes, so the fixtures of an old text stop matching. */
export function promptVersion(pack: PromptPack): string {
  return `${pack.id}@${pack.version}`;
}

/**
 * The instructions for a request: the pack with the limits of `core-model` filled in, and one last line with the
 * language of the report. Only data of FlawDot goes in, never anything that comes from the page.
 */
export function renderInstructions(pack: PromptPack, language: ReportLanguage): string {
  const filled = pack.template
    .replaceAll("{{MAX_FINDINGS}}", String(MAX_AI_FINDINGS))
    .replaceAll("{{MIN_CONFIDENCE}}", String(MIN_AI_CONFIDENCE));
  return `${filled}\nWrite the title, the explanation, the fix and the principle label in ${LANGUAGE_NAMES[language]}.`;
}

/** The keys that `toDrafts` accepts as they are; any other key becomes `other:<slug>`. */
export function ruleKeySet(pack: PromptPack): ReadonlySet<string> {
  return new Set(pack.ruleKeys.map((rule) => rule.key));
}
