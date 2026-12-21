# @flawdot/discovery

Finds the pages of a site from an address with HTTP requests and a reading of the text of the pages (and, for a site that
builds its links with JavaScript, with a browser that comes in through a port), groups
them by template, picks the one page that stands for each, and gives the options of the screen "New analysis" with the
estimate of captures, time and cost.

It imports only `@flawdot/core-model`. It has no browser of its own: a page is read as text, and the pages that need a browser
are read through the `RenderedLinks` port, which `@flawdot/capture` implements and the composition root gives it.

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
- `createUrlDiscovery({ http })` is the discovery half of the `url` input (`InputPlugin["discover"]`): it runs `findPages`,
  groups the templates and gives a `DiscoveryResult` with `groups`, `options` and `notes`:

  ```ts
  const { discover } = createUrlDiscovery({ http: createFetchHttpClient() });
  const result = await discover(
    "http://localhost:3000",
    { coverage: "site", viewports: ["desktop", "mobile"], ai: { kind: "none" }, limit: 20 },
    signal,
  );
  // result.options[0] is "recommended": a page for each template, with its captures, minutes and costUsd
  ```

- `mapLimit` runs work with at most 4 requests at the same time, and `scanTags` reads the tags of a page.

## How a search goes

1. The address is asked (a GET). With `coverage: "page"` that is all: one request.
2. `robots.txt` is read for its `Sitemap:` lines (the rules that disallow pages are only counted, see below), then the
   sitemaps: those it names or `/sitemap.xml`, an index and the sitemaps it lists (10 at most, one level), 500 addresses at most.
   A sitemap that is compressed (`.xml.gz`, or a gzip type) is read, also when it is packed twice: what comes out is cut at 5 MB
   after it is unpacked, and a file that is not valid (or has more layers) is left out. `<ns:loc>` is a location where `ns`
   stands for the namespace of the sitemap protocol: a prefix holds inside the element that declares it (in any case), and an
   element inside may declare it again for another namespace (`image:loc` and the like are not pages).
3. When the sitemaps gave fewer pages than `limit`, the links are followed: the links of the entry page (it is already
   downloaded), then the pages they lead to (at most 199 downloaded), whose own links are listed and not downloaded.
   Two levels, 200 pages known to the crawl at most. When the sitemaps gave `limit` pages or more the links are not followed
   (the pages are all there already); with `countInLinks: true` the first 20 pages that the entry leads to, in the order of
   the document, are still downloaded, only to count which page links to which: it adds, drops and moves no page.
4. The templates are decided on all the addresses together, and the result is put in order. The languages that the pages
   say (`lang` of the entry and of the pages that were downloaded, `hreflang` in the pages and in the sitemaps) decide
   what a first segment is: `/en` is a language on a site that says it is in `en`, and `/ai` is a section. A code with more
   subtags counts in each way a site writes it: `zh-Hant-TW` is a language for `/zh-hant-tw`, `/zh-hant`, `/zh-tw` and
   `/zh`. When no page says a language, a path of two letters is read as one.

The links of a page are its `<a href>` and `<area href>`, and the `<a>` of an `<svg>` (with `href` or `xlink:href`). A link to
the path of a router with a hash (`#/pricing`, `#!/pricing`) is a page: `normalizeUrl` keeps that fragment (and drops any
other), and the route follows the rule of the templates as a path does (`/#/blog/:slug`; the pages right under `#/` are
apart, like those of the root). The text of such a page is the text of its path, so it is never downloaded: without a
browser it is listed, and a template of routes stays by address with `templates_unverified`.

## Templates and options

`createUrlDiscovery` goes on from step 4 above:

1. The pages are grouped by the pattern of their address (`/blog/:slug`). A group of two pages or more is checked by the
   structure of up to 3 of its pages (the first, the middle and the last): a page is turned into its **skeleton**, the set of
   `parent>child` edges between its structural tags (`main>aside`, `ul>li`, `form>input`), so a list of 3 items and a list of 18 are
   the same, and two skeletons that are less than 0.8 alike (`SIMILAR_AT`) are two templates. The key of a divided group is the
   pattern and a short name of the skeleton: `/company/:slug#3f2a9c01`. A page that the search downloaded anyway is not asked
   again, and at most 60 pages are read for this in all (`SKELETON_FETCH_CAP`); a group is read whole or not at all.
2. A page that says its language (`<html lang="fr">`) under a folder with that name (`/fr/`) makes the folder a language, when
   the site declares some already, and the patterns are made again: `/fr/about` and `/fr/pricing` are two templates, and
   `/ai/about` and `/ai/pricing` (under `lang="en"`) are `/ai/:slug`. No request is added.
3. The page that stands for a template is the one that most pages link to, then one in a sitemap, then the one with the shorter
   address; the entry is the page of its own group.
4. The options: `recommended` is a page for each template (cut at `limit`, with a note), `all` is the pages up to `limit`
   (a page for each template first), and a single page has one option, `single`. Each has its `captures` (pages times viewports),
   `minutes` and `costUsd`, from `estimateRun` of core-model: 0.22 minutes and $0.0333 for a capture of the accurate level (a
   twentieth of that for the economy level), and no cost (`null`) without an API key or with Claude Code.

## A site that builds its links with JavaScript

A single-page app sends the same shell for every address and builds its links with a script, so the text of the entry has none.
With `createUrlDiscovery({ http, rendered })` (a `RenderedLinks` from `createRenderedLinks` of `@flawdot/capture`):

1. **When.** The browser is used only for `coverage: "site"` when the entry answered well and the sitemaps gave fewer than
   `limit` pages, for a site that builds its links: the text of the entry has no link to another page of the site (the ones
   to itself do not count), or it links to the routes of a router with a hash. A page whose text has links and that can run
   a script (a `<script>` of JavaScript, or an attribute of an event) is drawn once too: when the browser finds links that
   the text does not have (a menu that a script builds beside a footer that is written), it is such a site, and its links
   are the drawn ones and the written ones; otherwise the search goes on with the text. A page with no script is never
   drawn. Without the port, or in any other case, a search is what it was: the sitemaps, or the page that was given, with
   the note `single_page`.
2. **What it reads.** The entry, then the first 20 pages of the first level (in the order of the document, so the same ones
   every time), one at a time and without the ones a robots.txt disallows when it is respected. The pages that those link to
   are listed and not read. The links that the browser gives go through the same rule as any link (the origin, `normalizeUrl`,
   no file, the cap of 200 pages): a `//evil` address, a `javascript:` one or one with a password is dropped.
3. **How much.** One discovery reads at most 40 pages in the browser and spends at most 90 seconds of it (`RenderSession`), the
   search and the check of the templates together; a page that takes more than 10 seconds is left out. What is not read is
   listed, not counted as unreadable. The note `rendered_links` says how many pages were read.
4. **The templates of such a site.** The text of its pages is a shell, so a skeleton from it is no fact about the page: only the
   skeleton of the page as the browser drew it counts. The pages that stand for a group are read in the browser (one at a time,
   with what is left of the 40), and a group whose pages cannot be read that way stays by address with `templates_unverified`: two
   shells are never taken for one template. The same reads give the language of the pages.
5. **A login.** A page that asks for a login when the browser reads it (a login page, a 401 or 403, or a window with a
   password field that shows up over the page after it has loaded) is not read, and the note `login_required` says how many
   did, so that the user logs in and searches again (the reads use the saved login). It replaces `single_page` when the entry
   is the page that asked.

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
`body_truncated`, `robots_disallow`, `robots_applied`, `rendered_links` (links read from the page as a browser draws it),
`login_required` (pages that asked for a login in the browser), and from `createUrlDiscovery` `templates_capped` (more templates than the
limit) and `templates_unverified` (some templates could not be checked by their structure). The type is `DiscoveryNote` in core-model.

## Known limits

These are limits of what is built, and they are lifted before the first version is out.

- A site that builds its links with JavaScript is found only two levels deep (the links of the pages of the first level are
  listed, not followed). Links that a menu builds when it opens are found when the menu says so in its markup (a closed `<details>`, a control with `aria-expanded="false"` and `aria-haspopup`: opened, or passed over by the mouse, never clicked). Links that appear only after a click with no such sign, or in a closed shadow root, are not found: the reader never
  clicks, and a closed shadow root cannot be read from outside.
- With a big sitemap (`limit` pages or more) the browser is not used to find pages, only to see the structure of the groups
  (and `countInLinks` counts from the text, which for such a site is a shell).
- `countInLinks` is off by default (it costs up to 20 requests): without it, a sitemap of `limit` pages or more leaves only
  the entry page to count for `inLinks`, and the page chosen to stand for a template is a weaker guess.
- The languages come from what the pages say. A folder that no page declares is learned from the pages that are read for the
  skeletons, so one that is not read (a group the 60 reads did not reach) stays a section.
- Three pages are read of a group, so a rare variant of a template in a large group can go unseen, and the size of the
  templates that a division makes apart from the first is what was read of them. Past 60 pages read, the groups that are left
  stay by address with a note. The 0.8 threshold and the price of the economy level are not tuned on real sites.
- A page larger than the 5 MB that is read has no skeleton (it would be the skeleton of a part of it): a group of such pages
  stays by address, with the note `templates_unverified`.
- Without a browser, a page that is built with JavaScript has no structure in its text (the shell of a single-page app): two of
  them are taken for the same template. With one, a group that the 40 reads did not reach stays by address.
- The time of a search of such a site depends on the browser: about 0.8 s a page here, so about 20 s for the entry and the
  first level. The caps bound it (40 reads, 90 s), and what they leave out depends on how fast the machine is.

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
pnpm bench          # B1 (one page, 1 s) and B2 (200 URLs, 10 s, also grouped in templates), with the rest
```

The test site is `test/fixtures/site-64` (64 pages in 9 templates, with sitemaps, a robots.txt, circular links, tracking
parameters and links to other sites) and `site-spa`. They are written by `test/fixtures/make-site-64.mjs` and the files are in
git: run it again, then Prettier, only to change the site. The same files are the site in memory and the site on a
local server.
