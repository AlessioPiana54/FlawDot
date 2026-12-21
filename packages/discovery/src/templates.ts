import type { FoundPage } from "./find-pages.js";
import { MAX_LANGUAGES, languageForms } from "./languages.js";
import { SIMILAR_AT, similarity, type PageDigest } from "./skeleton.js";

/** How many pages of a template are read to see whether it is one. */
export const SAMPLES_PER_GROUP = 3;

/**
 * Which page stands for a template: the one that most pages link to, then one that a sitemap lists, then the one with
 * the shorter address, then by address, so that the choice is the same whatever the order the pages come in.
 */
export function compareRepresentative(a: FoundPage, b: FoundPage): number {
  if (a.inLinks !== b.inLinks) return b.inLinks - a.inLinks;
  if (a.inSitemap !== b.inSitemap) return a.inSitemap ? -1 : 1;
  if (a.url.length !== b.url.length) return a.url.length - b.url.length;
  return a.url < b.url ? -1 : a.url > b.url ? 1 : 0;
}

/**
 * The pages under each pattern, the best one first (the entry, when it is one of them, is first: it is downloaded
 * already and it is the page the user gave). The groups come in the order of the first page of each, which is the best
 * of the group, so the order does not depend on the order of the pages. `patterns` is where a page's template is
 * written, and not the page itself: after a language is learned the patterns are made again.
 */
export function groupByPattern(
  pages: readonly FoundPage[],
  patterns: ReadonlyMap<string, string>,
  entry: string,
): Map<string, FoundPage[]> {
  const groups = new Map<string, FoundPage[]>();
  for (const page of [...pages].sort(compareRepresentative)) {
    const key = patterns.get(page.url) ?? new URL(page.url).pathname;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [page]);
    else group.push(page);
  }
  for (const group of groups.values()) {
    const index = group.findIndex((page) => page.url === entry);
    if (index > 0) group.unshift(...group.splice(index, 1));
  }
  return groups;
}

/**
 * The pages to read to see whether a group is one template: all of a group of up to `max`, and for a larger one the
 * first, the last and the ones evenly between them, in the order of the group. The same pages every time.
 */
export function pickSamples(members: readonly FoundPage[], max = SAMPLES_PER_GROUP): string[] {
  if (members.length <= max) return members.map((page) => page.url);
  const picked = Array.from({ length: max }, (_, i) =>
    Math.ceil(((members.length - 1) * i) / (max - 1)),
  );
  return picked.map((index) => members[index]?.url ?? "");
}

export interface Sample {
  readonly url: string;
  readonly skeleton: ReadonlySet<string>;
}

/**
 * Puts the samples in clusters: each one joins the first cluster whose first sample it is {@link SIMILAR_AT} alike, and
 * starts a new one otherwise. It compares with the first of a cluster and not with the last, so that a page that
 * drifts a little from the one before does not chain two templates into one. The first sample is the first of the
 * first cluster.
 */
export function clusterBySkeleton<T extends Sample>(samples: readonly T[]): T[][] {
  const clusters: T[][] = [];
  for (const sample of samples) {
    const home = clusters.find((cluster) => {
      const first = cluster[0];
      return first !== undefined && similarity(first.skeleton, sample.skeleton) >= SIMILAR_AT;
    });
    if (home === undefined) clusters.push([sample]);
    else home.push(sample);
  }
  return clusters;
}

/** A folder that may be a language: two letters, with up to two subtags after them (`fr`, `pt-br`, `zh-hant-tw`). */
const FOLDER = /^[a-z]{2}(?:-[a-z0-9]{2,8}){0,2}$/;

/**
 * Adds to `languages` the first-segment folders that the pages under them say are their language: `/fr/about` with
 * `<html lang="fr">` makes `fr` a language, `/zh-tw/about` with `lang="zh-Hant-TW"` makes `zh-tw` one (any of
 * {@link languageForms}), and `/ai/about` with `lang="en"` does not make `ai` one. This is for the site that declares
 * some languages and has a folder for one that it does not declare: when it declares none, the shape of a language
 * already counts. Returns whether something was added, which is when the templates are to be made again.
 */
export function learnLanguages(
  digests: ReadonlyMap<string, PageDigest>,
  languages: Set<string>,
): boolean {
  if (languages.size === 0) return false;
  const known = new Set<string>();
  const know = (code: string): void => {
    for (const form of languageForms(code)) known.add(form);
  };
  for (const code of languages) know(code);

  let learned = false;
  for (const url of [...digests.keys()].sort()) {
    const lang = digests.get(url)?.lang;
    if (lang === null || lang === undefined || !URL.canParse(url)) continue;
    const folder = new URL(url).pathname.split("/")[1]?.toLowerCase() ?? "";
    if (!FOLDER.test(folder) || known.has(folder)) continue;
    if (!languageForms(lang).includes(folder)) continue;
    if (languages.size >= MAX_LANGUAGES) break;
    languages.add(folder);
    know(folder);
    learned = true;
  }
  return learned;
}
