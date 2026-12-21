import type { AbortSignalLike } from "@flawdot/core-model";
import type { HttpClient } from "./http.js";
import { declaredLanguages } from "./languages.js";
import { isRoutedAddress, normalizeUrl } from "./normalize.js";
import { CONCURRENCY, mapLimit } from "./pool.js";
import { RENDER_FIRST_LEVEL, type RenderSession } from "./rendered.js";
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
  /**
   * Reads the pages of the first level in a browser instead of downloading their text (a site that builds its links with
   * JavaScript has none in its text): the first {@link RENDER_FIRST_LEVEL} that are not skipped, one at a time, in the order of
   * the document. The others are listed and not read.
   */
  readonly render?: RenderSession;
  /** Where the address of each page whose skeleton came from the browser is put, when it is given. */
  readonly renderedPages?: Set<string>;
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
  /** How many pages were read in the browser (the ones that gave an answer). */
  readonly rendered: number;
}

/**
 * Follows the links two levels deep: the pages that the entry leads to (the first level) are downloaded, in parallel (or
 * read in a browser, one at a time and the first {@link RENDER_FIRST_LEVEL}, when `render` is given) and at most {@link CAPS.crawlPages} pages are known in all; the pages that the first level leads to are listed and not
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
  let rendered = 0;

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

  /** What a page that was read says, whether it was downloaded as text or drawn by a browser. */
  interface Read {
    readonly finalUrl: string;
    /** Normalized, on the origin. */
    readonly links: string[];
    /** The text that the language and the skeleton come from; undefined when there is none. */
    readonly text: string | undefined;
    readonly truncated: boolean;
  }
  const overHttp = async (url: string): Promise<Read | null> => {
    const page = await fetchHtmlPage(http, url, origin, signal);
    return page === null
      ? null
      : {
          finalUrl: page.finalUrl,
          links: pageLinks(page.response.body, page.finalUrl, origin),
          text: page.response.body,
          truncated: page.response.truncated,
        };
  };

  const inBrowser = async (render: RenderSession, url: string): Promise<Read | null> => {
    const read = await render.read(url, origin, signal);
    return read === null
      ? null
      : { finalUrl: read.finalUrl, links: read.links, text: read.html, truncated: false };
  };

  const firstLevel = discover(entry, input.entryLinks);
  if (input.follow) {
    const { render } = input;
    // The text of a page of a router with a hash is the text of the entry: only a browser reads such a page.
    const targets = firstLevel.filter(
      (url) => !input.skip(url) && (render !== undefined || !isRoutedAddress(url)),
    );
    const downloaded: { url: string; page: Read | null }[] = [];
    if (render === undefined) {
      downloaded.push(
        ...(await mapLimit(
          targets,
          CONCURRENCY,
          async (url) => ({ url, page: await overHttp(url) }),
          signal,
        )),
      );
    } else {
      // The browser is read one page at a time: it is one Chromium, and the site is asked politely.
      for (const url of targets.slice(0, RENDER_FIRST_LEVEL)) {
        if (!render.canRead()) break;
        downloaded.push({ url, page: await inBrowser(render, url) });
      }
    }
    for (const { url, page } of downloaded) {
      if (page === null) {
        unreadable.add(url);
        continue;
      }
      if (page.truncated) truncated += 1;
      if (render !== undefined) rendered += 1;
      const { text } = page;
      if (text !== undefined && input.languages !== undefined)
        declaredLanguages(text, input.languages);
      const here = normalizeUrl(page.finalUrl, page.finalUrl, origin) ?? url;
      if (text !== undefined && !page.truncated) {
        input.digests?.set(here, digestOf(text));
        if (render !== undefined) input.renderedPages?.add(here);
      }
      if (here !== url) {
        moved.set(url, here);
        crawled.delete(url);
        crawled.add(here);
        for (const from of inLinks.get(url) ?? []) link(from, here);
      }
      discover(here, page.links);
    }
  }

  return {
    urls: [...crawled],
    inLinks,
    unreadable,
    moved,
    dropped: dropped.size,
    truncated,
    rendered,
  };
}
