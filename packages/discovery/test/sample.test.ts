import { describe, expect, it } from "vitest";
import { SAMPLE_PAGES, sampleInLinks, type SampleInput } from "../src/sample.js";
import { never } from "./support/errors.js";
import { ORIGIN, createMemoryHttp } from "./support/memory-http.js";
import { html, links, type Page, type Site } from "./support/site.js";

const at = (path: string): string => `${ORIGIN}${path}`;

async function sample(
  pages: Record<string, Page>,
  input: Partial<SampleInput> & { links: readonly string[] },
) {
  const fake = createMemoryHttp(new Map(Object.entries(pages)) as Site);
  const languages = new Set<string>();
  const found = await sampleInLinks({
    http: fake.http,
    origin: ORIGIN,
    entry: at("/"),
    known: new Set([at("/"), at("/a"), at("/b"), at("/c")]),
    skip: () => false,
    languages,
    signal: never,
    ...input,
  });
  return { found, fake, languages };
}

describe("sampleInLinks", () => {
  it("gives which downloaded page links to which, among the pages that it knows", async () => {
    const { found } = await sample(
      { "/a": links("/b", "/c", "/elsewhere"), "/b": links("/c") },
      { links: [at("/a"), at("/b")] },
    );
    expect([...found.entries()].map(([to, from]) => [to, [...from]])).toEqual([
      [at("/b"), [at("/a")]],
      [at("/c"), [at("/a"), at("/b")]],
    ]);
  });

  it("does not ask the entry, and does not count a link of a page to itself", async () => {
    const { found, fake } = await sample(
      { "/a": links("/", "/a", "/b") },
      { links: [at("/"), at("/a")] },
    );
    expect(fake.paths()).toEqual(["/a"]);
    expect([...found.keys()].sort((x, y) => (x < y ? -1 : 1))).toEqual([at("/"), at("/b")]);
    expect(found.get(at("/a"))).toBeUndefined();
  });

  it("does not ask a page that must be skipped", async () => {
    const { fake } = await sample(
      { "/a": links("/b"), "/b": links("/a") },
      { links: [at("/a"), at("/b")], skip: (url) => url.endsWith("/b") },
    );
    expect(fake.paths()).toEqual(["/a"]);
  });

  it(`asks the first ${String(SAMPLE_PAGES)} of the links, in order, and no more`, async () => {
    const many = Array.from({ length: SAMPLE_PAGES + 5 }, (_, n) => `/n${String(n)}`);
    const { fake } = await sample(Object.fromEntries(many.map((path) => [path, html("")])), {
      links: many.map(at),
    });
    expect(fake.paths()).toEqual(many.slice(0, SAMPLE_PAGES));
  });

  it("counts nothing from a page that does not answer with a page", async () => {
    const { found } = await sample(
      { "/b": { type: "application/pdf", body: '<a href="/c">x</a>' } },
      { links: [at("/a"), at("/b")] },
    );
    expect(found.size).toBe(0);
  });

  it("collects the languages that the downloaded pages declare", async () => {
    const { languages } = await sample(
      { "/a": { body: '<html lang="it"><body></body></html>' } },
      { links: [at("/a")] },
    );
    expect([...languages]).toEqual(["it"]);
  });
});
