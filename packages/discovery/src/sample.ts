import type { AbortSignalLike } from "@flawdot/core-model";
import type { HttpClient } from "./http.js";
import { declaredLanguages } from "./languages.js";
import { normalizeUrl } from "./normalize.js";
import { CONCURRENCY, mapLimit } from "./pool.js";
import { digestOf, type PageDigest } from "./skeleton.js";
import { fetchHtmlPage, pageLinks } from "./sources.js";

/** How many pages of the first level are downloaded to count the links, at most. */
export const SAMPLE_PAGES = 20;

export interface SampleInput {
  readonly http: HttpClient;
  readonly origin: string;
  /** The entry: it is already downloaded, and it is not asked again. */
  readonly entry: string;
  /** The links of the entry page, in the order of the document. The first {@link SAMPLE_PAGES} are the sample. */
  readonly links: readonly string[];
  /** The pages of the result. A link to anything else counts for nothing: the sample adds no page. */
  readonly known: ReadonlySet<string>;
  /** Pages that must not be downloaded (disallowed by the robots.txt, when it is respected). */
  readonly skip: (url: string) => boolean;
  /** Where the languages that the downloaded pages declare are added. */
  readonly languages: Set<string>;
  /** Where the skeleton and the language of each downloaded page are put, by the address it ended at, when it is given. */
  readonly digests?: Map<string, PageDigest>;
  readonly signal: AbortSignalLike;
}

/**
 * For a site whose sitemaps already give all the pages that are wanted, and whose pages the search does not follow:
 * downloads the first {@link SAMPLE_PAGES} pages that the entry leads to (in the order of the document, so the same
 * ones every time), only to count which pages link to which. It returns the links between pages of the result, and
 * nothing else: no page is added, left out or moved, and a page that does not answer is simply not counted. What the
 * downloads say is taken in the order of the list and not of their arrival.
 */
export async function sampleInLinks(input: SampleInput): Promise<Map<string, Set<string>>> {
  const { http, origin, entry, links, known, skip, languages, signal } = input;
  const inLinks = new Map<string, Set<string>>();
  const sample = links.filter((url) => url !== entry && !skip(url)).slice(0, SAMPLE_PAGES);
  const downloaded = await mapLimit(
    sample,
    CONCURRENCY,
    async (url) => ({ url, page: await fetchHtmlPage(http, url, origin, signal) }),
    signal,
  );
  for (const { url, page } of downloaded) {
    if (page === null) continue;
    declaredLanguages(page.response.body, languages);
    // The page is where the redirects ended: two links that lead to the same page are one page that links.
    const here = normalizeUrl(page.finalUrl, page.finalUrl, origin) ?? url;
    if (!page.response.truncated) input.digests?.set(here, digestOf(page.response.body));
    for (const to of pageLinks(page.response.body, page.finalUrl, origin)) {
      if (to === here || !known.has(to)) continue;
      inLinks.set(to, (inLinks.get(to) ?? new Set()).add(here));
    }
  }
  return inLinks;
}
