import type { Category, ReportData } from "@flawdot/core-model";
import { fmt } from "../format.js";
import type { Labels } from "../labels/index.js";
import { appendixFacts } from "../model/index.js";

export interface AppendixProps {
  report: ReportData;
  labels: Labels;
}

/** The last page: how the scores are worked out, where the problems come from, and what "—" and "n/a" mean. */
export function Appendix({ report, labels }: AppendixProps) {
  const text = labels.print;
  const facts = appendixFacts(report);
  const names = (categories: readonly Category[]): string =>
    categories.map((category) => labels.category[category]).join(", ");
  return (
    <section className="fdp-appendix">
      <h2>{text.appendixTitle}</h2>

      <h3>{text.weightsTitle}</h3>
      <ul>
        {facts.weights.map((weight) => (
          <li key={weight.category}>
            {fmt(text.weightLine, {
              category: labels.category[weight.category],
              pct: weight.percent,
            })}
          </li>
        ))}
      </ul>

      <h3>{text.formulaTitle}</h3>
      <p>{fmt(text.formulaScore, { k: facts.formula.scoreK })}</p>
      <p>{fmt(text.formulaPenalty, facts.formula.penalty)}</p>
      <p>
        {fmt(text.formulaRepeat, {
          step: facts.formula.repeatStepPercent,
          cap: facts.formula.repeatCap,
        })}
      </p>
      <p>{text.formulaTotal}</p>

      <h3>{text.sourcesTitle}</h3>
      <p>{text.sourceRule}</p>
      {facts.ai === "none" ? (
        <p>{text.aiNone}</p>
      ) : (
        <>
          <p>{text.sourceAi}</p>
          {facts.models.length === 0 ? null : (
            <p>{fmt(text.aiModels, { models: facts.models.join(", ") })}</p>
          )}
        </>
      )}
      {facts.promptVersions.length === 0 ? null : (
        <p>
          {fmt(text.promptVersions, {
            versions: facts.promptVersions.map((v) => `${v.analyzer} ${v.version}`).join(", "),
          })}
        </p>
      )}
      {facts.needsReview === 0 ? null : <p>{fmt(text.needsReview, { n: facts.needsReview })}</p>}

      {facts.analyzedCategories.length === 0 ? null : (
        <p>{fmt(text.analyzedCategories, { categories: names(facts.analyzedCategories) })}</p>
      )}
      {facts.notAnalyzed.length === 0 ? null : (
        <p>{fmt(text.notAnalyzedCategories, { categories: names(facts.notAnalyzed) })}</p>
      )}
      <p>{text.dashMeaning}</p>
      <p>{text.naMeaning}</p>
    </section>
  );
}
