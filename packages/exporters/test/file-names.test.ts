import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "@flawdot/storage";
import { afterEach, describe, expect, it } from "vitest";
import { markdownName, pngName, slug } from "../src/file-names.js";
import { page, reportOf } from "./support/fixtures.js";

const folders: string[] = [];
afterEach(async () => {
  await Promise.all(
    folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
});
const store = async () => {
  const root = await mkdtemp(join(tmpdir(), "flawdot-names-"));
  folders.push(root);
  return createDirectoryArtifactStore(root, { keys: createMemoryKeyVault() });
};

describe("slug", () => {
  it.each([
    ["Pricing Plans", 50, "pricing-plans"],
    ["/blog/Post_1?x=1", 50, "blog-post-1-x-1"],
    ["Caffè Società", 50, "caffe-societa"],
    ["Fèsta", 50, "festa"],
    ["日本語", 50, ""],
    ["a".repeat(100), 10, "aaaaaaaaaa"],
    ["--a--b--", 50, "a-b"],
    ["", 50, ""],
  ])("turns %j into %j", (text, max, expected) => {
    expect(slug(text, max)).toBe(expected);
  });
});

describe("pngName", () => {
  const named = (url: string, viewport: "desktop" | "tablet" | "mobile" = "desktop") =>
    pngName({ url, viewport });

  it("says the site, the page, the viewport and a short mark of the address", () => {
    expect(named("https://example.com/pricing")).toMatch(
      /^example-com_pricing_desktop_[0-9a-f]{8}\.png$/,
    );
    expect(named("http://localhost:3000/", "mobile")).toMatch(
      /^localhost-3000_index_mobile_[0-9a-f]{8}\.png$/,
    );
  });

  it("is the same for the same page, and different for another viewport or another address", () => {
    expect(named("https://example.com/a")).toBe(named("https://example.com/a"));
    expect(named("https://example.com/a")).not.toBe(named("https://example.com/a", "mobile"));
    expect(named("https://example.com/a-b")).not.toBe(named("https://example.com/a/b"));
    expect(named("https://example.com/a?x=1")).not.toBe(named("https://example.com/a?x=2"));
    expect(named("https://example.com/#/a")).not.toBe(named("https://example.com/#/b"));
  });

  it("is a name that the store takes, for every kind of address", async () => {
    const artifacts = await store();
    const addresses = [
      "https://example.com/",
      "https://EXAMPLE.com/Ünï/ça va/日本語?q=%20&r=1#frag",
      "http://localhost:3000/a/b/c",
      "https://con.example/",
      "https://nul/",
      `https://example.com/${"x".repeat(600)}`,
      "https://127.0.0.1:8080/x",
      "https://xn--bcher-kva.example/",
    ];
    for (const [index, url] of addresses.entries()) {
      for (const viewport of ["desktop", "tablet", "mobile"] as const) {
        const name = pngName({ url, viewport });
        expect(name.length).toBeLessThanOrEqual(150);
        expect(name).toBe(name.toLowerCase());
        expect(() =>
          artifacts.pathFor("01HZZZZZZZZZZZZZZZZZZZZZZZ" as never, "export", name),
        ).not.toThrow();
      }
      expect(index).toBeGreaterThanOrEqual(0);
    }
  });

  it("does not depend on anything but the address and the viewport", () => {
    const base = { url: "https://example.com/a", viewport: "desktop" as const };
    expect(pngName({ ...base })).toBe(pngName({ ...base }));
  });

  it("uses a name for an address that cannot be read", () => {
    expect(named("not an address")).toMatch(/^site_page_desktop_[0-9a-f]{8}\.png$/);
  });
});

describe("markdownName", () => {
  it("says the site", () => {
    expect(markdownName(reportOf([page([], { url: "https://example.com/a" })]))).toBe(
      "example-com_report.md",
    );
    expect(markdownName(reportOf([page([], { url: "http://localhost:3000/" })]))).toBe(
      "localhost-3000_report.md",
    );
  });

  it("is a name that the store takes", async () => {
    const artifacts = await store();
    const name = markdownName(reportOf([page([], { url: "https://con/" })]));
    expect(() =>
      artifacts.pathFor("01HZZZZZZZZZZZZZZZZZZZZZZZ" as never, "export", name),
    ).not.toThrow();
  });
});
