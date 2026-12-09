import type { AbortSignalLike } from "@flawdot/core-model";
import type { HttpClient } from "./http.js";
import { declaredLanguages } from "./languages.js";
import { normalizeUrl } from "./normalize.js";
import { CONCURRENCY, mapLimit } from "./pool.js";
import { digestOf, type PageDigest } from "./skeleton.js";
import { CAPS, fetchHtmlPage, pageLinks } from "./sources.js";

export interface CrawlInput {
  readonly http: HttpClient;
  readonly origin: string;
  readonly entry: string;
  /** The links of the entry page, which is already downloaded (so they cost no request). */
  readonly entryLinks: readonly string[];
  /** The addresses that the sitemaps gave: a link that the crawl has no room for is not "left out" if it is one of them. */
  readonly known: ReadonlySet<string>;
  /** Whether to download the pages that the entry page leads to. Without it, the pages are listed and nothing more. */
  readonly follow: boolean;
  /** Pages that must not be downloaded (disallowed by the robots.txt, when it is respected). */
  readonly skip: (url: string) => boolean;
  /** Where the languages that the downloaded pages declare are added, when it is given. */
  readonly languages?: Set<string>;
  /** Where the skeleton and the language of each downloaded page are put, by the address it ended at, when it is given. */
  readonly digests?: Map<string, PageDigest>;
  readonly signal: AbortSignalLike;
}

export interface CrawlResult {
  /** The entry, and what the links led to: the first level and the pages that the first level links to. */
  readonly urls: string[];
  /** For each page, the pages that were downloaded and link to it. */
  readonly inLinks: Map<string, Set<string>>;
  /** Pages that were asked and did not answer with a page. */
  readonly unreadable: Set<string>;
  /** Pages that redirected on the origin: where each one was asked, and where it ended. */
  readonly moved: Map<string, string>;
  /** How many different addresses the search had no room for. */
  readonly dropped: number;
  /** How many of the downloaded pages were larger than the size that is read. */
  readonly truncated: number;
}

/**
 * Follows the links two levels deep: the pages that the entry leads to (the first level) are downloaded, in parallel
 * and at most {@link CAPS.crawlPages} pages are known in all; the pages that the first level leads to are listed and not
 * downloaded. What the downloads say is taken in the order of the list and not of their arrival, so the result does not
 * depend on which answer came first. A page that redirects on the origin is where it ended, with the links to it.
 */
export async function crawl(input: CrawlInput): Promise<CrawlResult> {
  const { http, origin, entry, signal } = input;
  const inLinks = new Map<string, Set<string>>();
  const crawled = new Set<string>([entry]);
  const unreadable = new Set<string>();
  const moved = new Map<string, string>();
  const dropped = new Set<string>();
  let truncated = 0;

  const link = (from: string, to: string): void => {
    if (from === to) return;
    inLinks.set(to, (inLinks.get(to) ?? new Set()).add(from));
  };
  /** Records the links of a page, and gives the addresses that are new to the search. */
  const discover = (from: string, links: readonly string[]): string[] => {
    const added: string[] = [];
    for (const raw of links) {
      const url = moved.get(raw) ?? raw;
      link(from, url);
      if (crawled.has(url)) continue;
      if (crawled.size >= CAPS.crawlPages) {
        if (!input.known.has(url)) dropped.add(url);
        continue;
      }
      crawled.add(url);
      added.push(url);
    }
    return added;
  };

  const firstLevel = discover(entry, input.entryLinks);
  if (input.follow) {
    const downloaded = await mapLimit(
      firstLevel.filter((url) => !input.skip(url)),
      CONCURRENCY,
      async (url) => ({ url, page: await fetchHtmlPage(http, url, origin, signal) }),
      signal,
    );
    for (const { url, page } of downloaded) {
      if (page === null) {
        unreadable.add(url);
        continue;
      }
      if (page.response.truncated) truncated += 1;
      if (input.languages !== undefined) declaredLanguages(page.response.body, input.languages);
      const here = normalizeUrl(page.finalUrl, page.finalUrl, origin) ?? url;
      if (!page.response.truncated) input.digests?.set(here, digestOf(page.response.body));
      if (here !== url) {
        moved.set(url, here);
        crawled.delete(url);
        crawled.add(here);
        for (const from of inLinks.get(url) ?? []) link(from, here);
      }
      discover(here, pageLinks(page.response.body, page.finalUrl, origin));
    }
  }

  return { urls: [...crawled], inLinks, unreadable, moved, dropped: dropped.size, truncated };
}
