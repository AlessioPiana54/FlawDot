import { describe, expect, it } from "vitest";
import type { FoundPage } from "../src/find-pages.js";
import type { PageDigest } from "../src/skeleton.js";
import {
  clusterBySkeleton,
  compareRepresentative,
  groupByPattern,
  learnLanguages,
  pickSamples,
} from "../src/templates.js";

const ORIGIN = "https://site.test";
const page = (path: string, inLinks = 0, inSitemap = false): FoundPage => ({
  url: `${ORIGIN}${path}`,
  templatePattern: "unused",
  inLinks,
  inSitemap,
});
const digest = (lang: string | null, ...edges: string[]): PageDigest => ({
  skeleton: new Set(edges),
  lang,
});

describe("compareRepresentative", () => {
  const sorted = (...pages: FoundPage[]): string[] =>
    pages.sort(compareRepresentative).map((p) => p.url.slice(ORIGIN.length));

  it("puts the page that most pages link to first", () => {
    expect(sorted(page("/a", 1), page("/b", 5), page("/c", 3))).toEqual(["/b", "/c", "/a"]);
  });

  it("then the one that a sitemap lists", () => {
    expect(sorted(page("/a", 2, false), page("/b", 2, true))).toEqual(["/b", "/a"]);
  });

  it("then the one with the shorter address", () => {
    expect(sorted(page("/blog/long-title", 2, true), page("/blog/b", 2, true))).toEqual([
      "/blog/b",
      "/blog/long-title",
    ]);
  });

  it("then by address, so that the order is the same whatever the order they come in", () => {
    expect(sorted(page("/b/2"), page("/a/2"), page("/c/2"))).toEqual(["/a/2", "/b/2", "/c/2"]);
    expect(sorted(page("/c/2"), page("/a/2"), page("/b/2"))).toEqual(["/a/2", "/b/2", "/c/2"]);
  });
});

describe("groupByPattern", () => {
  const patterns = (pairs: Record<string, string>): Map<string, string> =>
    new Map(Object.entries(pairs).map(([path, pattern]) => [`${ORIGIN}${path}`, pattern]));

  it("groups the pages by the pattern that is given, and not by the one they carry", () => {
    const pages = [page("/blog/a"), page("/blog/b"), page("/about")];
    const groups = groupByPattern(
      pages,
      patterns({ "/blog/a": "/blog/:slug", "/blog/b": "/blog/:slug", "/about": "/about" }),
      `${ORIGIN}/`,
    );
    expect([...groups.keys()]).toEqual(["/about", "/blog/:slug"]);
    expect(groups.get("/blog/:slug")?.map((p) => p.url)).toEqual([
      `${ORIGIN}/blog/a`,
      `${ORIGIN}/blog/b`,
    ]);
  });

  it("puts the best page of a group first", () => {
    const groups = groupByPattern(
      [page("/blog/a", 1), page("/blog/b", 9), page("/blog/c", 4)],
      patterns({ "/blog/a": "/b", "/blog/b": "/b", "/blog/c": "/b" }),
      `${ORIGIN}/`,
    );
    expect(groups.get("/b")?.map((p) => p.url.slice(ORIGIN.length))).toEqual([
      "/blog/b",
      "/blog/c",
      "/blog/a",
    ]);
  });

  it("puts the entry first in its own group, even when other pages are linked more", () => {
    const groups = groupByPattern(
      [page("/blog/a", 9), page("/blog/b", 0), page("/blog/c", 4)],
      patterns({ "/blog/a": "/b", "/blog/b": "/b", "/blog/c": "/b" }),
      `${ORIGIN}/blog/b`,
    );
    expect(groups.get("/b")?.map((p) => p.url.slice(ORIGIN.length))).toEqual([
      "/blog/b",
      "/blog/a",
      "/blog/c",
    ]);
  });

  it("puts the entry first in its own group when it is the second best", () => {
    const groups = groupByPattern(
      [page("/blog/a", 9), page("/blog/b", 5), page("/blog/c", 1)],
      patterns({ "/blog/a": "/b", "/blog/b": "/b", "/blog/c": "/b" }),
      `${ORIGIN}/blog/b`,
    );
    expect(groups.get("/b")?.map((p) => p.url.slice(ORIGIN.length))).toEqual([
      "/blog/b",
      "/blog/a",
      "/blog/c",
    ]);
  });

  it("gives the same groups, in the same order, whatever the order of the pages", () => {
    const pages = [page("/x/1", 2), page("/y", 1), page("/x/2", 2), page("/x/3", 7)];
    const map = patterns({ "/x/1": "/x", "/x/2": "/x", "/x/3": "/x", "/y": "/y" });
    const first = groupByPattern(pages, map, `${ORIGIN}/`);
    const second = groupByPattern([...pages].reverse(), map, `${ORIGIN}/`);
    expect([...second.entries()].map(([k, v]) => [k, v.map((p) => p.url)])).toEqual(
      [...first.entries()].map(([k, v]) => [k, v.map((p) => p.url)]),
    );
  });

  it("gives a page that has no pattern its own group, named by its address", () => {
    const groups = groupByPattern([page("/lost")], new Map(), `${ORIGIN}/`);
    expect([...groups.keys()]).toEqual(["/lost"]);
  });
});

describe("pickSamples", () => {
  const members = (count: number): FoundPage[] =>
    Array.from({ length: count }, (_, i) => page(`/p/${String(i)}`));
  const picked = (count: number): string[] =>
    pickSamples(members(count)).map((url) => url.slice(ORIGIN.length));

  it("takes all of a group of up to 3, and none of an empty one", () => {
    expect(picked(0)).toEqual([]);
    expect(picked(1)).toEqual(["/p/0"]);
    expect(picked(2)).toEqual(["/p/0", "/p/1"]);
    expect(picked(3)).toEqual(["/p/0", "/p/1", "/p/2"]);
  });

  it("takes the first, the middle and the last of a larger group, in the order of the group", () => {
    expect(picked(4)).toEqual(["/p/0", "/p/2", "/p/3"]);
    expect(picked(31)).toEqual(["/p/0", "/p/15", "/p/30"]);
  });

  it("takes the number it is asked for", () => {
    expect(pickSamples(members(31), 2).map((url) => url.slice(ORIGIN.length))).toEqual([
      "/p/0",
      "/p/30",
    ]);
  });
});

describe("clusterBySkeleton", () => {
  const sample = (name: string, ...edges: string[]): { url: string; skeleton: Set<string> } => ({
    url: name,
    skeleton: new Set(edges),
  });
  const names = (clusters: ReturnType<typeof clusterBySkeleton>): string[][] =>
    clusters.map((cluster) => cluster.map((s) => s.url));

  it("is one cluster for skeletons that are alike", () => {
    const same = ["a>b", "c>d", "e>f", "g>h"];
    expect(names(clusterBySkeleton([sample("x", ...same), sample("y", ...same)]))).toEqual([
      ["x", "y"],
    ]);
  });

  it("starts a cluster for a skeleton that is not like the first one of any", () => {
    expect(
      names(
        clusterBySkeleton([
          sample("team", "a>b", "b>c"),
          sample("jobs", "x>y", "y>z"),
          sample("team2", "a>b", "b>c"),
        ]),
      ),
    ).toEqual([["team", "team2"], ["jobs"]]);
  });

  it("joins at the threshold and splits under it", () => {
    const base = ["1", "2", "3", "4"];
    expect(names(clusterBySkeleton([sample("a", ...base), sample("b", ...base, "5")]))).toEqual([
      ["a", "b"],
    ]);
    expect(
      names(clusterBySkeleton([sample("a", ...base), sample("b", ...base.slice(0, 3), "5", "6")])),
    ).toEqual([["a"], ["b"]]);
  });

  it("compares with the first of a cluster and not with the last, so that a drift does not chain", () => {
    // a~b and b~c are alike (8 of 10), a~c is not (7 of 11): c does not join a's cluster through b.
    const range = (from: number, to: number): string[] =>
      Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
    const a = sample("a", ...range(1, 9));
    const b = sample("b", ...range(2, 10));
    const c = sample("c", ...range(3, 11));
    expect(names(clusterBySkeleton([a, b, c]))).toEqual([["a", "b"], ["c"]]);
  });

  it("has no cluster for no samples, and the first sample is always the first of the first cluster", () => {
    expect(clusterBySkeleton([])).toEqual([]);
    expect(names(clusterBySkeleton([sample("first", "q>r")]))).toEqual([["first"]]);
  });
});

describe("learnLanguages", () => {
  const at = (path: string): string => `${ORIGIN}${path}`;

  it("learns a folder that the page under it says is its language", () => {
    const languages = new Set(["en"]);
    const learned = learnLanguages(new Map([[at("/fr/about"), digest("fr", "a>b")]]), languages);
    expect(learned).toBe(true);
    expect([...languages].sort()).toEqual(["en", "fr"]);
  });

  it("learns the folder from the language of a region (`fr-ca` for `/fr/`), and a folder with a region", () => {
    const first = new Set(["en"]);
    learnLanguages(new Map([[at("/fr/a"), digest("fr-ca")]]), first);
    expect(first.has("fr")).toBe(true);
    const second = new Set(["en"]);
    learnLanguages(new Map([[at("/pt-br/a"), digest("pt-br")]]), second);
    expect(second.has("pt-br")).toBe(true);
  });

  it("does not learn a folder that the page does not say is its language", () => {
    const languages = new Set(["en"]);
    const learned = learnLanguages(
      new Map([
        [at("/ai/about"), digest("en")],
        [at("/ai/pricing"), digest(null)],
        [at("/de/about"), digest("fr")],
      ]),
      languages,
    );
    expect(learned).toBe(false);
    expect([...languages]).toEqual(["en"]);
  });

  it("does not learn a folder that is longer than a language, or one that is not letters", () => {
    const languages = new Set(["en"]);
    expect(
      learnLanguages(
        new Map([
          [at("/blog/a"), digest("blog")],
          [at("/f1/a"), digest("f1")],
          [at("/fra/a"), digest("fra")],
        ]),
        languages,
      ),
    ).toBe(false);
  });

  it("does not learn from the first segment of a page that is in the root, which has a segment of its own", () => {
    const languages = new Set(["en"]);
    expect(learnLanguages(new Map([[at("/"), digest("fr")]]), languages)).toBe(false);
  });

  it("learns nothing when the site declared no language: the shape of a language already counts", () => {
    const languages = new Set<string>();
    expect(learnLanguages(new Map([[at("/fr/a"), digest("fr")]]), languages)).toBe(false);
    expect(languages.size).toBe(0);
  });

  it("does not say it learned what it already knew", () => {
    const languages = new Set(["en", "fr"]);
    expect(learnLanguages(new Map([[at("/fr/a"), digest("fr")]]), languages)).toBe(false);
  });

  it("does not grow past the number of languages that a search keeps", () => {
    const languages = new Set(Array.from({ length: 100 }, (_, i) => `x${String(i)}`));
    expect(learnLanguages(new Map([[at("/fr/a"), digest("fr")]]), languages)).toBe(false);
    expect(languages.size).toBe(100);
  });

  it("keeps the same folder when there is room for one, whatever the order of the pages", () => {
    const full = (): Set<string> => new Set(Array.from({ length: 99 }, (_, i) => `x${String(i)}`));
    const one = full();
    learnLanguages(
      new Map([
        [at("/fr/a"), digest("fr")],
        [at("/de/a"), digest("de")],
      ]),
      one,
    );
    const other = full();
    learnLanguages(
      new Map([
        [at("/de/a"), digest("de")],
        [at("/fr/a"), digest("fr")],
      ]),
      other,
    );
    expect(one.has("de")).toBe(true);
    expect(one.has("fr")).toBe(false);
    expect([...other].sort()).toEqual([...one].sort());
  });

  it("is not tripped by an address it cannot read", () => {
    const languages = new Set(["en"]);
    expect(learnLanguages(new Map([["not an address", digest("fr")]]), languages)).toBe(false);
  });
});
