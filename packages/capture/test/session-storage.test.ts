import { describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { acceptReport, readOpenPages } from "../src/session-storage.js";

const SITE = "https://app.example.com";
const items = [{ name: "token", value: "t" }];

describe("what a report of a page is worth", () => {
  it("is its items when the page names the origin that is heard", () => {
    expect(acceptReport(SITE, SITE, items)).toEqual({ origin: SITE, items });
  });

  it("is nothing when the page names another origin than the frame that is heard now", () => {
    expect(acceptReport(SITE, "https://evil.example", items)).toBeUndefined();
    expect(acceptReport(SITE, undefined, items)).toBeUndefined();
  });

  it("is nothing for a frame with no http origin", () => {
    expect(acceptReport(undefined, undefined, items)).toBeUndefined();
  });

  it("is nothing when the items are not items of a login", () => {
    expect(acceptReport(SITE, SITE, [{ name: "a", value: 1 }])).toBeUndefined();
    expect(acceptReport(SITE, SITE, "x")).toBeUndefined();
  });
});

describe("reading the open pages", () => {
  const frame = (url: string, evaluate: () => Promise<unknown>) => ({ url: () => url, evaluate });
  const pageOf = (...frames: ReturnType<typeof frame>[]) =>
    ({ frames: () => frames }) as unknown as Page;
  const any = (): boolean => true;

  it("reads the frames that it is asked for, one for each origin of a page", async () => {
    const reads: string[] = [];
    const seen = (url: string, value: string) =>
      frame(url, async () => {
        reads.push(url);
        return [{ name: "k", value }];
      });
    const page = pageOf(
      seen(SITE + "/a", "1"),
      seen(SITE + "/b", "2"),
      seen("https://ads.example/x", "3"),
    );

    const found = await readOpenPages([page], (origin) => origin === SITE, 50);

    expect(found).toEqual(new Map([[SITE, [{ name: "k", value: "1" }]]]));
    expect(reads).toEqual([SITE + "/a"]);
  });

  it("does not wait for a frame that never answers, and still reads the others", async () => {
    const stuck = frame(SITE + "/stuck", () => new Promise(() => undefined));
    const fine = frame("https://other.example/x", async () => items);
    const started = Date.now();

    const found = await readOpenPages([pageOf(stuck, fine)], any, 50);

    expect(Date.now() - started).toBeLessThan(900);
    expect(found).toEqual(new Map([["https://other.example", items]]));
  });

  it("gives nothing for a frame that fails or gives what is not items", async () => {
    const failing = frame(SITE + "/f", () => Promise.reject(new Error("gone")));
    const odd = frame("https://odd.example/x", async () => "not items");

    expect(await readOpenPages([pageOf(failing, odd)], any, 50)).toEqual(new Map());
  });
});
