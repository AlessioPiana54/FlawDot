import type { AbortSignalLike } from "@flawdot/core-model";
import type { FoundPage, SearchTrace } from "./find-pages.js";
import { cancelled, type HttpClient } from "./http.js";
import { templatePatterns } from "./pattern.js";
import { CONCURRENCY, mapLimit } from "./pool.js";
import { digestOf, skeletonKey } from "./skeleton.js";
import { fetchHtmlPage } from "./sources.js";
import { clusterBySkeleton, groupByPattern, learnLanguages, pickSamples } from "./templates.js";

/** Pages read in all to check the templates by their structure: a site with many templates is checked in part. */
export const SKELETON_FETCH_CAP = 60;
/** The templates are made at most this many times: once, and again when a page says a folder is a language. */
const ROUNDS = 2;

/** A set of pages that one search treats as one template: they have one pattern and one structure. */
export interface TemplateGroup {
  /** The pattern (`/blog/:slug`), with `#` and the name of the structure when a pattern holds more than one. */
  readonly key: string;
  /** The best page of the group first: the entry when it is in it, else the most linked. */
  readonly members: readonly FoundPage[];
  /** The pages that were read to see the structure, the first one standing for the group. One page when none was. */
  readonly samples: readonly string[];
  /** Whether the structure was checked. A group of one page is, because there is nothing to check. */
  readonly verified: boolean;
}

export interface Inspected {
  readonly groups: readonly TemplateGroup[];
  /** The key of the group of each page. */
  readonly keyOf: ReadonlyMap<string, string>;
  /** The groups of more than one page whose structure could not be checked: the cap, or pages that did not answer. */
  readonly unverified: number;
}

export interface InspectInput {
  readonly http: HttpClient;
  readonly origin: string;
  readonly entry: string;
  readonly pages: readonly FoundPage[];
  /** What the search downloaded already (not asked again), and the languages: both grow with what is read here. */
  readonly trace: SearchTrace;
  readonly signal: AbortSignalLike;
}

/**
 * Groups the pages by template: by the pattern of their address, and then by the structure of the pages that are read.
 * A group of 2 pages or more is checked with up to 3 of them (the first, the middle and the last, so the same ones
 * every time) and divided when they are not alike; a page that the search downloaded already is not asked again, and at
 * most {@link SKELETON_FETCH_CAP} pages are read in all. The larger groups are planned first (ties by their best page), and a group is read
 * whole or not at all, so what is left out does not depend on the order of the answers. The pages that
 * are read also say their language: a folder that a page says is its language (`/fr/` under `lang="fr"`) is one, and the
 * patterns are made again with it. Only a cancel throws; a page that does not answer leaves its group unchecked.
 */
export async function inspectTemplates(input: InspectInput): Promise<Inspected> {
  const { http, origin, entry, pages, trace, signal } = input;
  if (signal.aborted) throw cancelled();
  const urls = pages.map((page) => page.url);
  const tried = new Set<string>();
  let budget = SKELETON_FETCH_CAP;
  let groups = new Map<string, FoundPage[]>();

  for (let round = 1; ; round += 1) {
    groups = groupByPattern(pages, templatePatterns(urls, trace.languages), entry);
    // The larger groups first; the sort is stable, so groups of a size keep the order of their best page.
    const largestFirst = [...groups.values()].sort((x, y) => y.length - x.length);
    const plan: string[] = [];
    for (const members of largestFirst) {
      if (members.length < 2) continue;
      const missing = pickSamples(members).filter(
        (url) => !trace.digests.has(url) && !tried.has(url),
      );
      if (missing.length > budget) continue;
      plan.push(...missing);
      budget -= missing.length;
    }
    const read = await mapLimit(
      plan,
      CONCURRENCY,
      async (url) => ({ url, page: await fetchHtmlPage(http, url, origin, signal) }),
      signal,
    );
    for (const { url, page } of read) {
      tried.add(url);
      if (page !== null && !page.response.truncated) {
        trace.digests.set(url, digestOf(page.response.body));
      }
    }
    if (round >= ROUNDS || !learnLanguages(trace.digests, trace.languages)) break;
  }

  const result: TemplateGroup[] = [];
  const keyOf = new Map<string, string>();
  let unverified = 0;
  const add = (group: TemplateGroup): void => {
    result.push(group);
    for (const member of group.members) keyOf.set(member.url, group.key);
  };

  for (const [pattern, members] of groups) {
    const [first] = members;
    if (first === undefined) continue;
    if (members.length === 1) {
      add({ key: pattern, members, samples: [first.url], verified: true });
      continue;
    }
    const read = pickSamples(members).flatMap((url) => {
      const digest = trace.digests.get(url);
      return digest === undefined ? [] : [{ url, skeleton: digest.skeleton }];
    });
    if (read.length < 2) {
      unverified += 1;
      add({ key: pattern, members, samples: [first.url], verified: false });
      continue;
    }
    const clusters = clusterBySkeleton(read);
    const [home] = clusters;
    if (clusters.length === 1 || home === undefined) {
      add({ key: pattern, members, samples: read.map((s) => s.url), verified: true });
      continue;
    }
    // Each cluster is a template of its own. The pages that were not read go with the first cluster, the one of the
    // best page, so the size of the others is what was read of them and no more.
    const apart = new Set(clusters.slice(1).flatMap((cluster) => cluster.map((s) => s.url)));
    for (const cluster of clusters) {
      const inCluster = new Set(cluster.map((s) => s.url));
      add({
        key: `${pattern}#${skeletonKey(cluster[0]?.skeleton ?? new Set())}`,
        members: members.filter((m) =>
          cluster === home ? !apart.has(m.url) : inCluster.has(m.url),
        ),
        samples: cluster.map((s) => s.url),
        verified: true,
      });
    }
  }
  return { groups: result, keyOf, unverified };
}
