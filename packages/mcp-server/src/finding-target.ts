import {
  FlawDotError,
  canonicalAddress,
  type ReportData,
  type ReportFinding,
  type ViewportName,
} from "@flawdot/core-model";
import { ADDRESS_MAX, PLACES_LISTED, plain, refOf } from "./format.js";

/** How a problem is named to be ignored or brought back. Exactly one of `number` and `ref` is set. */
export interface FindingQuery {
  /** The circle of the problem, as the picture and flawdot_next say it. Only a problem that is not ignored has one. */
  readonly number?: number | undefined;
  /** The first characters of its fingerprint: how an ignored problem, which has no number, is named. */
  readonly ref?: string | undefined;
  /** The page and the picture of the viewport that the number is on, when it is on several pictures. */
  readonly page?: string | undefined;
  readonly viewport?: ViewportName | undefined;
}

export interface FoundProblem {
  readonly fingerprint: string;
  readonly title: string;
}

/**
 * The problem of a run that a query names. A circle number is the number on one picture, so on a run of several pictures
 * the same number can be on different problems: then it says which pictures, and does not guess. The same problem on
 * several pictures (one template at two viewports) is one problem and is not ambiguous, because ignoring it is one act
 * on the fingerprint. Throws INVALID_INPUT when there is none or it cannot tell.
 */
export function findProblem(report: ReportData, query: FindingQuery): FoundProblem {
  const wantedPage = query.page === undefined ? undefined : canonicalAddress(query.page.trim());
  const pages = report.pages.filter(
    (page) =>
      page.status === "done" &&
      (query.viewport === undefined || page.viewport === query.viewport) &&
      (wantedPage === undefined || canonicalAddress(page.url) === wantedPage),
  );

  const matches = (entry: ReportFinding): boolean =>
    query.ref === undefined
      ? !entry.ignored && entry.finding.number === query.number
      : refOf(entry.finding.fingerprint) === query.ref;

  const found = new Map<string, { title: string; places: string[] }>();
  for (const page of pages) {
    for (const entry of page.findings) {
      if (!matches(entry)) continue;
      const { fingerprint, title } = entry.finding;
      const place = `${plain(page.url, ADDRESS_MAX)} at ${page.viewport}`;
      const known = found.get(fingerprint);
      if (known === undefined) found.set(fingerprint, { title, places: [place] });
      else if (!known.places.includes(place)) known.places.push(place);
    }
  }

  const [only, ...others] = [...found.entries()];
  if (only === undefined) {
    throw new FlawDotError(
      "INVALID_INPUT",
      query.ref === undefined
        ? `There is no problem with the number ${String(query.number)} in this run, on the pictures asked for. The numbers are the circles of the pictures that flawdot_next gave; a problem that is ignored has no number, use its ref.`
        : `No problem of this run has the ref ${plain(query.ref, 40)}. The refs are in the list of ignored problems that flawdot_next gives.`,
    );
  }
  if (others.length > 0) {
    const places = [only, ...others]
      .flatMap(([, problem]) => problem.places)
      .slice(0, PLACES_LISTED)
      .join("; ");
    throw new FlawDotError(
      "INVALID_INPUT",
      query.ref === undefined
        ? `The number ${String(query.number)} is on different problems on different pictures: ${places}. Say the page and the viewport (the pictures are one for each page and screen size).`
        : `The ref ${plain(query.ref, 40)} fits more than one problem: ${places}. Use the number of the circle with the page and the viewport.`,
    );
  }
  return { fingerprint: only[0], title: only[1].title };
}
