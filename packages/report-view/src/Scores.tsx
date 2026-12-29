import { CATEGORIES, type Band, type Category, type ReportData } from "@flawdot/core-model";
import { fmt } from "./format.js";
import type { Labels } from "./labels/index.js";

export interface ScoresProps {
  labels: Labels;
  /** The total, 0-100, or `null` when nothing was analyzed. It is shown as "—", never as 0 or 100. */
  score: number | null;
  band: Band | null;
  /** Absent for the total of a site, which has no categories of its own. */
  categories?: Readonly<Record<Category, number | null>> | undefined;
  /** The categories that do not apply to the page: their `null` is "n/a" and not "not analyzed". */
  notApplicable?: readonly Category[] | undefined;
  comparedWith?: ReportData["comparedWith"] | undefined;
}

function Value({
  value,
  applicable,
  labels,
}: {
  value: number | null;
  applicable: boolean;
  labels: Labels;
}) {
  if (value !== null) return <>{value}</>;
  if (!applicable) return <>{labels.scores.notApplicable}</>;
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="fd-visually-hidden">{labels.scores.notAnalyzed}</span>
    </>
  );
}

/** The score as a number and as a word (the band), and the four categories. */
export function Scores({
  labels,
  score,
  band,
  categories,
  notApplicable,
  comparedWith,
}: ScoresProps) {
  return (
    <section className="fd-scores" aria-label={labels.scores.total}>
      <p className="fd-scores__total">
        <span className="fd-scores__value">
          <Value value={score} applicable={true} labels={labels} />
        </span>
        {band === null ? null : <span className="fd-scores__band">{labels.band[band]}</span>}
      </p>
      {categories === undefined ? null : (
        <dl className="fd-scores__categories">
          {CATEGORIES.map((category) => (
            <div key={category} className="fd-scores__category">
              <dt>{labels.category[category]}</dt>
              <dd>
                <Value
                  value={categories[category]}
                  applicable={notApplicable?.includes(category) !== true}
                  labels={labels}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {comparedWith === undefined ? null : (
        <p className="fd-scores__compared">
          {fmt(labels.scores.compared, {
            new: comparedWith.new,
            stillOpen: comparedWith.stillOpen,
            fixed: comparedWith.fixed,
          })}
        </p>
      )}
    </section>
  );
}
