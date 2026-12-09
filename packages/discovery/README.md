# @flawdot/discovery

Finds the pages of a site from an address, with no browser: only HTTP requests and a reading of the text of the pages. It is
the first half of what the screen "New analysis" needs. The second half (the templates, the one page that stands for each,
and the estimate of time and cost) comes after it and uses what is here.

It imports only `@flawdot/core-model`, and nothing here is for the browser: a page is read as text.

## What it offers

```ts
import { findPages, createFetchHttpClient } from "@flawdot/discovery";

const found = await findPages(
  "http://localhost:3000",
  { coverage: "site", limit: 20 }, // or "page"
  createFetchHttpClient(),
  signal,
);
// found.origin, found.entry, found.totalFound, found.pages[], found.notes[]
```

- `findPages(address, { coverage, limit, respectRobots?, countInLinks? }, http, signal)` gives the pages it found. Each has its normalized
  `url`, its `templatePattern` (`/blog/:slug`, `/products/:id`), `inLinks` (how many downloaded pages link to it) and
  `inSitemap`. The entry comes first, then the most linked, then by address. `totalFound` is the real number: `limit` does not cut
  the list, because grouping needs all of it.
- `createFetchHttpClient({ timeoutMs, maxBytes })` is the client on the `fetch` of Node. Tests give a site in memory
  behind the same `HttpClient` port.
- `mapLimit` runs work with at most 4 requests at the same time, and `scanTags` reads the tags of a page: the next step
  uses both for the skeletons.

## How a search goes

1. The address is asked (a GET). With `coverage: "page"` that is all: one request.
2. `robots.txt` is read for its `Sitemap:` lines (the rules that disallow pages are only counted, see below), then the
   sitemaps: those it names or `/sitemap.xml`, an index and the sitemaps it lists (10 at most, one level), 500 addresses at most.
   A sitemap that is compressed (`.xml.gz`, or a gzip type) is read, also when it is packed twice: what comes out is cut at 5 MB
   after it is unpacked, and a file that is not valid (or has more layers) is left out. `<ns:loc>` is a location when the file
   declares `ns` (on any element, in any case) as the namespace of the sitemap protocol (`image:loc` and the like are not pages).
3. When the sitemaps gave fewer pages than `limit`, the links are followed: the links of the entry page (it is already
   downloaded), then the pages they lead to (at most 199 downloaded), whose own links are listed and not downloaded.
   Two levels, 200 pages known to the crawl at most. When the sitemaps gave `limit` pages or more the links are not followed
   (the pages are all there already); with `countInLinks: true` the first 20 pages that the entry leads to, in the order of
   the document, are still downloaded, only to count which page links to which: it adds, drops and moves no page.
4. The templates are decided on all the addresses together, and the result is put in order. The languages that the pages
   say (`lang` of the entry and of the pages that were downloaded, `hreflang` in the pages and in the sitemaps) decide
   what a first segment is: `/en` is a language on a site that says it is in `en`, and `/ai` is a section. When no page
   says a language, a path of two letters is read as one.

## What it never does

- It never goes outside the origin of the address. A link, a sitemap location or a redirect to another origin (another
  scheme, host or port, `www` or not) is not followed and not asked. An address that itself redirects to another origin is
  an `INVALID_INPUT` that says where (`https://example.com redirects to https://www.example.com: use that address.`).
- It sends GET and nothing else, no cookies and no credentials, at most 4 requests at a time, each within 10 s, and it
  reads at most 5 MB of a body, counted after the decompression.
- Whatever goes wrong with a sitemap or a page only leaves that out (and is counted in the notes). The first request is the
  exception: no answer is `UNREACHABLE`, `TIMEOUT` or `CANCELLED`. Messages name the origin and never a path or a query.

## robots.txt

Its rules that disallow pages are **not** respected by default: FlawDot looks at the site of whoever runs it, and a
development site often disallows everything. When the file disallows some of the pages found, the result says how many
(the note `robots_disallow`), so that the screen can ask the user and search again with `respectRobots: true`, which leaves
those pages out and does not download them. The entry is never left out.

## Notes

`found.notes` tell what the user should know: `no_sitemap`, `single_page` (a single-page app: only the page that was
given), `sitemap_capped`, `sitemap_other_origin`, `crawl_capped`, `pages_unreadable`, `entry_error_status`,
`body_truncated`, `robots_disallow`, `robots_applied`. The type is `DiscoveryNote` in core-model.

## Known limits

These are limits of what is built, and they are lifted before the first version is out (the pages that are built with JavaScript are planned work).

- Pages that are only reached with JavaScript are not found: a single-page app is its sitemap, or the page that was given.
  A later version can look at the page in the browser.
- `countInLinks` is off by default (it costs up to 20 requests): without it, a sitemap of `limit` pages or more leaves only
  the entry page to count for `inLinks`, and the page chosen to stand for a template is a weaker guess.
- The languages come from what the pages say. A site that says one language in `<html lang>` and has other folders
  (`/fr/`) that no page declares reads `/fr/about` and `/fr/pricing` as the section `/fr/:slug`; the pages that are
  downloaded under `/fr/` usually say it. A code with more than one subtag (`zh-Hant-TW`) is a language for `/zh-hant-tw` and
  `/zh`, not for `/zh-hant`. The step that groups the templates reads the `lang` of the pages that it downloads for the
  skeletons, and settles the folders that no page declares.
- A prefix of the sitemap namespace counts for the whole file, and not only inside the element that declares it.

## Settled by what follows

- The slug rule has to guess: `/company/team` and `/company/careers` are taken for `/company/:slug`. The check of the
  skeletons that comes next splits what is wrong, so this is not a limit of the product.

## Choices (not limits)

- An address in the sitemaps is not checked by a request: it would cost a request for each of up to 500 pages, and a page
  that is gone fails its capture, which can be tried again.
- A redirect of the address to another origin (`http` to `https`, `www` or not) is an error that says where, and is not
  followed: a project is one origin.
- With `respectRobots`, the pages behind a page that is left out are not found, so the number in the note is of the pages
  that were found and then left out.
- Private addresses are not refused: FlawDot is a local tool, and `localhost` is what it is for. Only a version in the
  cloud needs that (CLAUDE.md, section 7).

## Working on it

```
pnpm --filter @flawdot/discovery test
pnpm bench          # B1 (one page, 1 s) and B2 (200 URLs, 10 s), with the rest
```

The test site is `test/fixtures/site-64` (64 pages in 9 templates, with sitemaps, a robots.txt, circular links, tracking
parameters and links to other sites) and `site-spa`. They are written by `test/fixtures/make-site-64.mjs` and the files are in
git: run it again, then Prettier, only to change the site. The same files are the site in memory and the site on a
local server.
