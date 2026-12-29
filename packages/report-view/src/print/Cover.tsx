import type { ReportData } from "@flawdot/core-model";
import { hostOf, pageLabel, topProblems, utcStamp } from "../model/index.js";
import { fmt } from "../format.js";
import type { Labels } from "../labels/index.js";
import { Scores } from "../Scores.js";
import { sourceLabel } from "../source-label.js";

export interface CoverProps {
  report: ReportData;
  labels: Labels;
}

/** The first page: the site, the date, the score of the site and the problems that matter most. */
export function Cover({ report, labels }: CoverProps) {
  const text = labels.print;
  const top = topProblems(report);
  return (
    <section className="fdp-cover">
      <h1 dir="auto">{fmt(text.coverTitle, { site: hostOf(report) })}</h1>
      <p className="fdp-meta">
        {fmt(text.generated, { date: utcStamp(report.run.finishedAt ?? report.run.startedAt) })}
      </p>
      <Scores labels={labels} score={report.site.score} band={report.site.band} />
      <p className="fdp-meta">
        {fmt(text.analyzed, { n: report.site.pagesAnalyzed, total: report.site.pagesTotal })}
      </p>
      <h2>{text.topTitle}</h2>
      {top.length === 0 ? (
        <p>{text.topNone}</p>
      ) : (
        <ol className="fdp-top">
          {top.map((problem) => {
            const { finding } = problem;
            const place = {
              page: pageLabel(problem.pageUrl),
              viewport: labels.viewport[problem.viewport],
            };
            const where =
              finding.number === null
                ? fmt(text.topWherePage, place)
                : fmt(text.topWhere, { ...place, n: finding.number });
            return (
              <li key={finding.id} className="fdp-top__item">
                <span className="fd-card__number" data-severity={finding.severity}>
                  {finding.number ?? labels.finding.page}
                </span>
                <div>
                  <p className="fdp-top__title" dir="auto">
                    {finding.title}
                  </p>
                  <p className="fdp-top__meta">
                    {[
                      labels.severity[finding.severity],
                      labels.category[finding.category],
                      sourceLabel(finding, labels),
                    ].join(" · ")}
                  </p>
                  <p className="fdp-top__meta">
                    {where}
                    {problem.name === undefined ? null : (
                      <>
                        {" "}
                        <q dir="auto">{problem.name}</q>
                      </>
                    )}
                    {problem.alsoOn === 0 ? null : ` · ${fmt(text.alsoOn, { n: problem.alsoOn })}`}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
