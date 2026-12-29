import {
  estimateRun,
  pathOf,
  type AiMode,
  type DiscoverOptions,
  type DiscoverProgress,
  type DiscoveryNote,
  type DiscoveryResult,
  type InputPlugin,
  type PageTarget,
  type RenderedLinks,
} from "@flawdot/core-model";
import {
  findPages,
  type FindPagesOptions,
  type FoundPage,
  type SearchTrace,
} from "./find-pages.js";
import type { HttpClient } from "./http.js";
import { inspectTemplates, type TemplateGroup } from "./inspect.js";
import { createRenderSession, loginNote } from "./rendered.js";

type Option = DiscoveryResult["options"][number];

/**
 * The template of a page alone: its path, and the route of a router with a hash after it (`/#/about`, `/app/#/about`),
 * as `singlePagePlan` of core-model writes it. A route is the only fragment that `normalizeUrl` keeps.
 */
function pageTemplate(url: string): string {
  const path = pathOf(url);
  const hash = url.indexOf("#");
  return hash === -1 ? path : `${path === "/" ? "" : path}/${url.slice(hash)}`;
}

const target = (page: FoundPage, templateKey: string, templateSize: number): PageTarget => ({
  url: page.url,
  templateKey,
  templateSize,
});

function option(
  id: Option["id"],
  isRecommended: boolean,
  pages: PageTarget[],
  viewports: number,
  ai: AiMode,
): Option {
  return { id, isRecommended, pages, ...estimateRun({ pages: pages.length, viewports, ai }) };
}

/** The group of the entry first (the page the user gave), then the larger ones, and among equals the order of their best page (a stable sort over groups that `groupByPattern` already gives that way). */
function ordered(groups: readonly TemplateGroup[], entry: string): TemplateGroup[] {
  const hasEntry = (group: TemplateGroup): boolean => group.members.some((m) => m.url === entry);
  return [...groups].sort(
    (a, b) => Number(hasEntry(b)) - Number(hasEntry(a)) || b.members.length - a.members.length,
  );
}

function searchOptions(opts: DiscoverOptions): FindPagesOptions {
  return {
    coverage: opts.coverage,
    limit: opts.limit,
    ...(opts.respectRobots === undefined ? {} : { respectRobots: opts.respectRobots }),
    ...(opts.countInLinks === undefined ? {} : { countInLinks: opts.countInLinks }),
  };
}

/**
 * The discovery half of the `url` input: finds the pages of a site from an address, groups them by template (by the
 * pattern of the address and by the structure of the pages) and gives the options the user chooses from, each with its
 * captures, minutes and cost, the recommended one first: a page for each template. `all` is the pages up to the limit,
 * a page for each template first so that a small limit still covers them. A single page has one option. It sees only the
 * `HttpClient` port, so a test gives it a site in memory and the composition root the real one.
 */
export function createUrlDiscovery(deps: {
  readonly http: HttpClient;
  /** A browser, for a site that builds its links with JavaScript. Without it, such a site is the page that was given and its sitemaps. */
  readonly rendered?: RenderedLinks;
}): Pick<InputPlugin, "discover"> {
  return {
    async discover(input, opts, signal): Promise<DiscoveryResult> {
      const trace: SearchTrace = { digests: new Map(), languages: new Set() };
      // A listener that fails must not stop a search: it only records.
      const tell = (progress: DiscoverProgress): void => {
        try {
          opts.onProgress?.(progress);
        } catch {
          // ignored on purpose
        }
      };
      // The reads of the browser have a limit for the whole discovery: the search and the templates share it.
      const render =
        deps.rendered === undefined
          ? undefined
          : createRenderSession(deps.rendered, {
              onRead: (done, total) => {
                tell({ step: "browser", done, total });
              },
            });
      tell({ step: "pages" });
      const found = await findPages(input, searchOptions(opts), deps.http, signal, trace, render);
      const viewports = opts.viewports.length;
      const notes: DiscoveryNote[] = [...found.notes];

      if (opts.coverage === "page") {
        const [page] = found.pages;
        const key = pageTemplate(found.entry);
        return {
          origin: found.origin,
          totalFound: found.totalFound,
          ...(notes.length > 0 ? { notes } : {}),
          groups: [
            { templateKey: key, size: 1, representative: found.entry, samples: [found.entry] },
          ],
          options: [
            option(
              "single",
              true,
              page === undefined ? [] : [target(page, key, 1)],
              viewports,
              opts.ai,
            ),
          ],
        };
      }

      tell({ step: "templates" });
      const inspected = await inspectTemplates({
        http: deps.http,
        origin: found.origin,
        entry: found.entry,
        pages: found.pages,
        trace,
        ...(render === undefined ? {} : { render }),
        signal,
      });
      const groups = ordered(inspected.groups, found.entry);
      const representatives = groups.flatMap((group) => {
        const [page] = group.members;
        return page === undefined ? [] : [target(page, group.key, group.members.length)];
      });
      const recommended = representatives.slice(0, opts.limit);
      const chosen = new Set(representatives.map((t) => t.url));
      const sizes = new Map(groups.map((g) => [g.key, g.members.length]));
      const rest = found.pages.flatMap((page): PageTarget[] => {
        const key = inspected.keyOf.get(page.url);
        return chosen.has(page.url) || key === undefined
          ? []
          : [target(page, key, sizes.get(key) ?? 1)];
      });
      const all = [...representatives, ...rest].slice(0, opts.limit);

      if (representatives.length > opts.limit) {
        const left = representatives.length - opts.limit;
        notes.push({
          code: "templates_capped",
          message: `The site has ${String(representatives.length)} templates and the limit is ${String(opts.limit)} pages: the recommended option covers ${String(opts.limit)} of them, the entry page's and the largest.`,
          count: left,
        });
      }
      // The pages that the check of the templates read in the browser can ask for a login too.
      const logins = render?.logins ?? 0;
      if (logins > 0) {
        const at = notes.findIndex((n) => n.code === "login_required");
        if (at === -1) notes.push(loginNote(logins));
        else notes[at] = loginNote(logins);
      }
      if (inspected.unverified > 0) {
        notes.push({
          code: "templates_unverified",
          message: `${String(inspected.unverified)} templates could not be checked by the structure of their pages (the search reads a limited number of pages, or some did not answer): their pages are grouped by address only.`,
          count: inspected.unverified,
        });
      }

      return {
        origin: found.origin,
        totalFound: found.totalFound,
        ...(notes.length > 0 ? { notes } : {}),
        groups: groups.map((group) => ({
          templateKey: group.key,
          size: group.members.length,
          representative: group.members[0]?.url ?? "",
          samples: [...group.samples],
        })),
        options: [
          option("recommended", true, recommended, viewports, opts.ai),
          option("all", false, all, viewports, opts.ai),
        ],
      };
    },
  };
}
