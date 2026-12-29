import {
  AI_MODEL_LABEL,
  CATEGORIES,
  type AiModel,
  type Category,
  type ReportData,
} from "@flawdot/core-model";

export interface AppendixFacts {
  /** The weights in force when the report was built, as percents, in the order of the categories. */
  weights: { category: Category; percent: number }[];
  formula: {
    scoreK: number;
    penalty: { critical: number; medium: number; low: number };
    repeatStepPercent: number;
    repeatCap: number;
  };
  /** Who wrote the AI suggestions: nobody (rules only), the key of the user, or Claude Code. */
  ai: "none" | "byok" | "subscription";
  /** The names of the models, in order. */
  models: string[];
  promptVersions: { analyzer: string; version: string }[];
  /** How many places axe could not decide: they are not in the scores. */
  needsReview: number;
  analyzedCategories: Category[];
  /** The categories that show "—": not analyzed, and not because they did not apply to the pages. */
  notAnalyzed: Category[];
}

const ascending = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const nameOf = (model: string): string =>
  Object.hasOwn(AI_MODEL_LABEL, model) ? AI_MODEL_LABEL[model as AiModel] : model;

/** Everything that the method of the report says, as data: the words are the view's. */
export function appendixFacts(report: ReportData): AppendixFacts {
  const { run, weights, appendix, pages } = report;
  const models = new Set(appendix.models);
  if (run.ai.kind === "subscription") models.add("claude-code");
  if (run.ai.kind === "byok") models.add(run.ai.model);

  const done = pages.filter((page) => page.status === "done");
  const doesNotApply = (category: Category): boolean =>
    done.length > 0 && done.every((page) => page.notApplicable?.includes(category) === true);

  return {
    weights: CATEGORIES.map((category) => ({
      category,
      percent: Math.round(weights[category] * 1000) / 10,
    })),
    formula: {
      scoreK: appendix.formula.scoreK,
      penalty: { ...appendix.formula.penalty },
      repeatStepPercent: Math.round(appendix.formula.repeatStep * 100),
      repeatCap: appendix.formula.repeatCap,
    },
    ai: run.ai.kind,
    models: [...models].map(nameOf).sort(ascending),
    promptVersions: Object.entries(appendix.promptVersions ?? {})
      .map(([analyzer, version]) => ({ analyzer, version }))
      .sort((a, b) => ascending(a.analyzer, b.analyzer)),
    needsReview: appendix.needsReview,
    analyzedCategories: [...appendix.analyzedCategories],
    notAnalyzed: CATEGORIES.filter(
      (category) => !appendix.analyzedCategories.includes(category) && !doesNotApply(category),
    ),
  };
}
