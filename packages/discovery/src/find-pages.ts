import {
  FlawDotError,
  httpUrlSchema,
  parseOrThrow,
  type AbortSignalLike,
  type DiscoveryNote,
} from "@flawdot/core-model";
import { crawl } from "./crawl.js";
import { declaredLanguages } from "./languages.js";
import { cancelled, getSameOrigin, type HttpClient } from "./http.js";
import { normalizeUrl } from "./normalize.js";
import { templatePatterns } from "./pattern.js";
import { sampleInLinks } from "./sample.js";
import { digestOf, type PageDigest } from "./skeleton.js";
import { CAPS, isHtml, pageLinks, pathAndQuery, readRobots, readSitemaps } from "./sources.js";

export interface FindPagesOptions {
  coverage: "page" | "site";
  /**
   * How many pages the user wants (default 20 where it comes from). It is not a cut of the result: `totalFound` is the
   * real number and the grouping needs all of them. Here it decides one thing: the links of the pages are followed
   * when the sitemaps gave fewer pages than this.
   */
  limit: number;
  /** Leave out the pages that the robots.txt disallows (and do not fetch them). Off by default. */
  respectRobots?: boolean;
  /**
   * When the sitemaps give `limit` pages or more, the links are not followed and only the entry counts for the links
   * to a page. With this, the first 20 pages that the entry leads to are downloaded (the same ones every time) only to
   * count who links to whom, so that the page that stands for a template is not chosen by the entry alone. It adds no
   * page and changes no note. Off by default: it costs up to 20 requests.
   */
  countInLinks?: boolean;
}

/**
 * What a search leaves for the step that groups the pages, when it is given one: the skeleton and the language of each
 * page that the search downloaded anyway (the entry, the pages of the first level, the sample), by the address that the
 * page has in the result, so that the check of the templates does not ask for them again. Only the small digest of a
 * page is kept and never its text. The languages are the ones that the search reads, the sitemaps' too, and they are the
 * set that the step that groups the pages goes on adding to. Nothing is added by a search of one page.
 */
export interface SearchTrace {
  readonly digests: Map<string, PageDigest>;
  readonly languages: Set<string>;
}

export interface FoundPage {
  /** Normalized. */
  url: string;
  /** The template of the address, as a path: `/blog/:slug`. */
  templatePattern: string;
  /** How many of the pages that were downloaded link to it (itself not counted). */
  inLinks: number;
  inSitemap: boolean;
}

export interface FoundPages {
  origin: string;
  /** The address that was given, after the redirects that stayed on the origin, normalized. */
  entry: string;
  /** The entry first, then the others by the number of links to them (most first), then by address. */
  pages: FoundPage[];
  totalFound: number;
  notes: DiscoveryNote[];
}

/** The entry first, then the pages that most pages link to, then by address: the same order whatever the arrival of the answers. */
function rank(
  urls: readonly string[],
  entry: string,
  inLinks: ReadonlyMap<string, ReadonlySet<string>>,
  inSitemap: ReadonlySet<string>,
  languages?: ReadonlySet<string>,
): FoundPage[] {
  const patterns = templatePatterns(urls, languages);
  return urls
    .map((url): FoundPage => ({
      url,
      templatePattern: patterns.get(url) ?? "/",
      inLinks: inLinks.get(url)?.size ?? 0,
      inSitemap: inSitemap.has(url),
    }))
    .sort((a, b) =>
      a.url === entry
        ? -1
        : b.url === entry
          ? 1
          : b.inLinks - a.inLinks || (a.url < b.url ? -1 : 1),
    );
}

const note = (code: DiscoveryNote["code"], message: string, count?: number): DiscoveryNote =>
  count === undefined ? { code, message } : { code, message, count };

/**
 * Finds the pages of a site from an address, with no browser: the address itself, the sitemaps (the robots.txt names
 * them, or `/sitemap.xml`), and when they gave few pages, the links of the pages, two levels deep. It never goes outside
 * the origin of the address: a link, a sitemap location or a redirect to another origin is not followed and not asked.
 *
 * Throws INVALID_INPUT for an address that is not an http(s) address, one that redirects to another origin (the
 * message says where, so the user can use that address) and one that is not a web page; UNREACHABLE, TIMEOUT or
 * CANCELLED when the first request does not get an answer. Whatever goes wrong with anything else (a sitemap, a link)
 * only leaves that out. With `coverage: "page"` it asks the address and nothing else.
 */
export async function findPages(
  address: string,
  options: FindPagesOptions,
  http: HttpClient,
  signal: AbortSignalLike,
  trace?: SearchTrace,
): Promise<FoundPages> {
  if (!Number.isInteger(options.limit) || options.limit < 1) {
    throw new FlawDotError(
      "INVALID_INPUT",
      "The limit of pages must be a whole number above zero.",
    );
  }
  const given = parseOrThrow(httpUrlSchema, address, { what: "address" });
  const start = normalizeUrl(given, given);
  if (start === null) {
    throw new FlawDotError(
      "INVALID_INPUT",
      "That address cannot be used: it is too long or too deep.",
    );
  }
  const origin = new URL(start).origin;

  const followed = await getSameOrigin(http, start, origin, signal);
  if (followed.kind === "offsite") {
    throw new FlawDotError(
      "INVALID_INPUT",
      followed.origin === null
        ? `${origin} redirects to something that is not a web page.`
        : `${origin} redirects to ${followed.origin}: use that address.`,
    );
  }
  const { response } = followed;
  if (!isHtml(response.contentType)) {
    throw new FlawDotError("INVALID_INPUT", `${origin} did not answer with a web page.`);
  }
  const entry = normalizeUrl(followed.finalUrl, followed.finalUrl, origin) ?? start;
  const notes: DiscoveryNote[] = [];
  if (response.status >= 400) {
    notes.push(
      note(
        "entry_error_status",
        `The page answered with status ${String(response.status)}: its links are not followed.`,
      ),
    );
  }
  const truncatedNote = (count: number): void => {
    if (count === 0) return;
    notes.push(
      note(
        "body_truncated",
        `${String(count)} pages are larger than the size that is read: only the first part of them was read.`,
        count,
      ),
    );
  };

  if (options.coverage === "page") {
    truncatedNote(response.truncated ? 1 : 0);
    const pages = rank([entry], entry, new Map(), new Set());
    return { origin, entry, pages, totalFound: pages.length, notes };
  }

  if (signal.aborted) throw cancelled();
  const languages = trace?.languages ?? new Set<string>();
  if (response.status < 400) {
    declaredLanguages(response.body, languages);
    // A body that was cut gives the skeleton of a part of the page: it is not kept.
    if (!response.truncated) trace?.digests.set(entry, digestOf(response.body));
  }
  const robotsFile = await readRobots(http, origin, signal);
  const { robots } = robotsFile;
  const sitemaps = await readSitemaps(
    http,
    robotsFile.sitemaps.length > 0 ? robotsFile.sitemaps : [`${origin}/sitemap.xml`],
    origin,
    signal,
    languages,
  );
  const inSitemap = new Set(sitemaps.pages);

  const entryLinks =
    response.status < 400 ? pageLinks(response.body, followed.finalUrl, origin) : [];
  const follow = inSitemap.size < options.limit;
  const skip = (url: string): boolean =>
    options.respectRobots === true && robots !== null && robots.isDisallowed(pathAndQuery(url));
  const searched = await crawl({
    http,
    origin,
    entry,
    entryLinks,
    known: new Set([entry, ...sitemaps.pages]),
    follow,
    skip,
    languages,
    ...(trace === undefined ? {} : { digests: trace.digests }),
    signal,
  });

  const urls = new Set<string>([entry, ...sitemaps.pages, ...searched.urls]);
  for (const url of searched.unreadable) urls.delete(url);
  for (const [from, to] of searched.moved) {
    // A page that moved is where it ended, also when a sitemap lists the old address.
    urls.delete(from);
    urls.add(to);
    if (inSitemap.delete(from)) inSitemap.add(to);
  }

  const blocked =
    robots?.hasDisallow === true
      ? [...urls].filter((url) => url !== entry && robots.isDisallowed(pathAndQuery(url)))
      : [];
  if (options.respectRobots === true) for (const url of blocked) urls.delete(url);

  const inLinks = new Map(searched.inLinks);
  if (options.countInLinks === true && !follow) {
    const sampled = await sampleInLinks({
      http,
      origin,
      entry,
      links: entryLinks,
      known: urls,
      skip,
      languages,
      ...(trace === undefined ? {} : { digests: trace.digests }),
      signal,
    });
    for (const [to, froms] of sampled)
      inLinks.set(to, new Set([...(inLinks.get(to) ?? []), ...froms]));
  }

  const otherOrigin = robotsFile.otherOrigin + sitemaps.otherOrigin;
  if (sitemaps.capped) {
    notes.push(
      note(
        "sitemap_capped",
        `The sitemaps list more than ${String(CAPS.sitemapUrls)} pages: only the first ${String(CAPS.sitemapUrls)} are used.`,
      ),
    );
  }
  if (otherOrigin > 0) {
    notes.push(
      note(
        "sitemap_other_origin",
        `${String(otherOrigin)} addresses in the sitemaps are on another site and were left out (a development site often lists the real domain).`,
        otherOrigin,
      ),
    );
  }
  if (searched.dropped > 0) {
    notes.push(
      note(
        "crawl_capped",
        `The site has more pages than the search follows (${String(CAPS.crawlPages)}): ${String(searched.dropped)} were left out.`,
        searched.dropped,
      ),
    );
  }
  if (searched.unreadable.size > 0) {
    notes.push(
      note(
        "pages_unreadable",
        `${String(searched.unreadable.size)} pages did not answer with a web page and were left out.`,
        searched.unreadable.size,
      ),
    );
  }
  if (blocked.length > 0) {
    notes.push(
      options.respectRobots === true
        ? note(
            "robots_applied",
            `${String(blocked.length)} pages that the robots.txt of ${origin} disallows were left out.`,
            blocked.length,
          )
        : note(
            "robots_disallow",
            `The robots.txt of ${origin} disallows ${String(blocked.length)} of the pages found. They are included: you can leave them out.`,
            blocked.length,
          ),
    );
  }
  if (sitemaps.pages.length === 0) {
    notes.push(
      note("no_sitemap", "No sitemap was found: the pages come from the links of the pages."),
    );
  }
  if (urls.size === 1) {
    notes.push(
      note(
        "single_page",
        "Only this page will be analyzed: it has no sitemap and no links to other pages (a single-page app?). Add pages by hand if you need more.",
      ),
    );
  }
  truncatedNote((response.truncated ? 1 : 0) + searched.truncated);

  const pages = rank([...urls], entry, inLinks, inSitemap, languages);
  return { origin, entry, pages, totalFound: pages.length, notes };
}
