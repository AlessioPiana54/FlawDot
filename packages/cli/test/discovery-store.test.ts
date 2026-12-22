import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Clock, PageTarget } from "@flawdot/core-model";
import { createPrivateTextFiles } from "@flawdot/storage";
import {
  DISCOVERY_MAX_AGE_MS,
  DISCOVERY_MAX_BYTES,
  DISCOVERY_MAX_PAGES,
  createDiscoveryStore,
} from "../src/discovery-store.js";

const SITE = "http://shop.example";
const page = (path: string, templateKey = path, templateSize = 1): PageTarget => ({
  url: `${SITE}${path}`,
  templateKey,
  templateSize,
});
const PAGES = [page("/"), page("/products/shoes", "/products/:slug", 12), page("/about")];

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

// Files are made in a real folder; what a restricted folder takes on Windows is the business of the storage package.
function setup(start = new Date("2026-12-01T10:00:00.000Z")) {
  const root = mkdtempSync(join(tmpdir(), "flawdot-discovery-"));
  folders.push(root);
  let now = start;
  const clock: Clock = { now: () => now };
  const files = createPrivateTextFiles({
    root,
    restrict: { file: () => undefined, folder: () => undefined },
  });
  return {
    root,
    store: createDiscoveryStore({ files, clock }),
    at: (date: Date) => void (now = date),
    plus: (ms: number) => void (now = new Date(now.getTime() + ms)),
  };
}

describe("the pages of a discovery, kept in a folder", () => {
  it("gives back what was saved, with the templates it was saved with", async () => {
    const { store } = setup();
    await store.save(SITE, PAGES);
    expect(await store.load(SITE)).toEqual(PAGES);
  });

  it("gives nothing for a site that was never saved", async () => {
    const { store } = setup();
    expect(await store.load("http://other.example")).toBeUndefined();
  });

  it("replaces what it had of the site", async () => {
    const { store } = setup();
    await store.save(SITE, PAGES);
    await store.save(SITE, [page("/new")]);
    expect(await store.load(SITE)).toEqual([page("/new")]);
  });

  it("keeps a file for each project, named by it, and nothing else in the folder", async () => {
    const { store, root } = setup();
    await store.save(SITE, PAGES);
    await store.save("http://localhost:3000", [
      { url: "http://localhost:3000/", templateKey: "/", templateSize: 1 },
    ]);
    const names = readdirSync(root).filter((name) => !name.startsWith("."));
    expect(names.sort()).toEqual(["project-localhost~3000.json", "project-shop.example.json"]);
  });

  it("is the file of the site that asks: another scheme of the same host is another record", async () => {
    const { store } = setup();
    await store.save("https://shop.example", [
      { url: "https://shop.example/", templateKey: "/", templateSize: 1 },
    ]);
    expect(await store.load(SITE)).toBeUndefined();
    expect(await store.load("https://shop.example")).toHaveLength(1);
  });

  it.each([
    ["is not JSON", "{ nope"],
    ["is empty", ""],
    ["is not an object", "[1,2,3]"],
    [
      "has another version",
      JSON.stringify({
        version: 2,
        origin: SITE,
        savedAt: "2026-12-01T10:00:00.000Z",
        pages: PAGES,
      }),
    ],
    [
      "has no pages",
      JSON.stringify({ version: 1, origin: SITE, savedAt: "2026-12-01T10:00:00.000Z" }),
    ],
    [
      "says another origin",
      JSON.stringify({
        version: 1,
        origin: "http://evil.example",
        savedAt: "2026-12-01T10:00:00.000Z",
        pages: PAGES,
      }),
    ],
    ["has no date", JSON.stringify({ version: 1, origin: SITE, pages: PAGES })],
    [
      "has a date that is not one",
      JSON.stringify({ version: 1, origin: SITE, savedAt: "yesterday", pages: PAGES }),
    ],
  ])("gives nothing for a file that %s, and does not throw", async (_why, text) => {
    const { store, root } = setup();
    writeFileSync(join(root, "project-shop.example.json"), text);
    await expect(store.load(SITE)).resolves.toBeUndefined();
  });

  it("gives nothing for a file that is larger than the limit", async () => {
    const { store, root } = setup();
    writeFileSync(join(root, "project-shop.example.json"), "x".repeat(DISCOVERY_MAX_BYTES + 1));
    await expect(store.load(SITE)).resolves.toBeUndefined();
  });

  it("leaves out the pages of another origin and the ones that are not valid, and keeps the rest", async () => {
    const { store, root } = setup();
    writeFileSync(
      join(root, "project-shop.example.json"),
      JSON.stringify({
        version: 1,
        origin: SITE,
        savedAt: "2026-12-01T10:00:00.000Z",
        pages: [
          page("/ok"),
          { url: "http://evil.example/", templateKey: "/", templateSize: 1 },
          { url: "http://user:pass@shop.example/secret", templateKey: "/s", templateSize: 1 },
          { url: `${SITE}/zero`, templateKey: "/zero", templateSize: 0 },
          { url: `${SITE}/nokey`, templateKey: "", templateSize: 1 },
          "not a page",
          null,
        ],
      }),
    );
    expect(await store.load(SITE)).toEqual([page("/ok")]);
  });

  it("gives nothing when no page of the file is valid", async () => {
    const { store, root } = setup();
    writeFileSync(
      join(root, "project-shop.example.json"),
      JSON.stringify({
        version: 1,
        origin: SITE,
        savedAt: "2026-12-01T10:00:00.000Z",
        pages: [{ url: 3 }],
      }),
    );
    expect(await store.load(SITE)).toBeUndefined();
  });

  it("lasts 30 days, and no more", async () => {
    const { store, plus } = setup();
    await store.save(SITE, PAGES);
    plus(DISCOVERY_MAX_AGE_MS);
    expect(await store.load(SITE)).toEqual(PAGES);
    plus(1);
    expect(await store.load(SITE)).toBeUndefined();
  });

  it("does not trust a record that is dated from the future", async () => {
    const { store, at } = setup(new Date("2026-12-10T00:00:00.000Z"));
    await store.save(SITE, PAGES);
    at(new Date("2026-11-01T00:00:00.000Z"));
    expect(await store.load(SITE)).toBeUndefined();
  });

  it("keeps no more pages than the limit: in the file, and when it reads a file that has more", async () => {
    const { store, root } = setup();
    const many = Array.from({ length: DISCOVERY_MAX_PAGES + 10 }, (_, i) => page(`/p${String(i)}`));
    await store.save(SITE, many);
    const record = JSON.parse(readFileSync(join(root, "project-shop.example.json"), "utf8")) as {
      pages: unknown[];
    };
    expect(record.pages).toHaveLength(DISCOVERY_MAX_PAGES);
    const loaded = await store.load(SITE);
    expect(loaded).toHaveLength(DISCOVERY_MAX_PAGES);
    expect(loaded?.[0]?.url).toBe(`${SITE}/p0`);

    writeFileSync(
      join(root, "project-shop.example.json"),
      JSON.stringify({
        version: 1,
        origin: SITE,
        savedAt: "2026-12-01T10:00:00.000Z",
        pages: many,
      }),
    );
    expect(await store.load(SITE)).toHaveLength(DISCOVERY_MAX_PAGES);
  });

  it("refuses to save what would be larger than the limit, and says so by failing", async () => {
    const { store } = setup();
    const huge = Array.from({ length: DISCOVERY_MAX_PAGES }, (_, i) => ({
      url: `${SITE}/${"a".repeat(2000)}${String(i)}`,
      templateKey: "t".repeat(2000),
      templateSize: 1,
    }));
    await expect(store.save(SITE, huge)).rejects.toBeInstanceOf(Error);
    expect(await store.load(SITE)).toBeUndefined();
  });

  it("refuses an origin that is not a site, and gives nothing for it", async () => {
    const { store } = setup();
    await expect(store.save("not a site", PAGES)).rejects.toBeInstanceOf(Error);
    expect(await store.load("not a site")).toBeUndefined();
  });

  it("writes the date of the clock and the origin in the record", async () => {
    const { store, root } = setup(new Date("2026-12-01T10:00:00.000Z"));
    await store.save(SITE, PAGES);
    const record = JSON.parse(
      readFileSync(join(root, "project-shop.example.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(record).toMatchObject({ version: 1, origin: SITE, savedAt: "2026-12-01T10:00:00.000Z" });
  });
});
