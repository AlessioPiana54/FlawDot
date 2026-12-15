import { describe, expect, it } from "vitest";
import { acceptReport } from "../src/session-storage.js";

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
