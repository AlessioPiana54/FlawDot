import { describe, expect, it } from "vitest";
import { hostOf, pageLabel, topProblems, utcStamp } from "../../src/model/cover.js";
import { finding, item, page, reportOf } from "../support/fixtures.js";

describe("utcStamp: the date of the report", () => {
  it("is written from the text of the date, in UTC, the same on every machine", () => {
    expect(utcStamp("2026-12-29T10:16:45.000Z")).toBe("2026-12-29 10:16 UTC");
    expect(utcStamp("2027-01-01T00:00:00.000Z")).toBe("2027-01-01 00:00 UTC");
  });
});

describe("hostOf: the site of the report", () => {
  it("is the host that all the pages share, with its port", () => {
    const report = reportOf([
      page([], { url: "http://localhost:3000/" }),
      page([], { url: "http://localhost:3000/about" }),
    ]);
    expect(hostOf(report)).toBe("localhost:3000");
  });

  it("falls back on the project when the pages are on several hosts", () => {
    const report = reportOf([
      page([], { url: "https://a.example/" }),
      page([], { url: "https://b.example/" }),
    ]);
    expect(hostOf(report)).toBe("example.com");
  });

  it("falls back on the project when there is no page", () => {
    expect(hostOf(reportOf([]))).toBe("example.com");
  });
});

describe("pageLabel: a page without its origin", () => {
  it("is the path with the query", () => {
    expect(pageLabel("https://example.com/blog/post?x=1#top")).toBe("/blog/post?x=1");
    expect(pageLabel("https://example.com")).toBe("/");
  });

  it("keeps the route of a router with a hash, which is another page", () => {
    expect(pageLabel("https://example.com/#/pricing")).toBe("/#/pricing");
    expect(pageLabel("https://example.com/app#!/team")).toBe("/app#!/team");
  });

  it("gives an address that cannot be read as it is", () => {
    expect(pageLabel("not a url")).toBe("not a url");
  });
});

type Level = "critical" | "medium" | "low";
const rule = (n: number, severity: Level, ruleKey: string, extra = {}) =>
  finding(n, severity, { seed: n, ruleKey, ...extra });
const ai = (n: number, severity: Level, confidence: number, ruleKey: string) =>
  finding(n, severity, { seed: n, ruleKey, ai: confidence });

describe("topProblems: the first problems of the cover", () => {
  it("orders by severity, then rule before AI, then confidence", () => {
    const report = reportOf([
      page([
        item(rule(1, "low", "r-low")),
        item(ai(2, "critical", 0.5, "a-crit-ai-50")),
        item(rule(3, "critical", "r-crit")),
        item(ai(4, "critical", 0.9, "a-crit-ai-90")),
        item(rule(5, "medium", "r-med")),
      ]),
    ]);
    expect(topProblems(report).map((p) => p.finding.ruleKey)).toEqual([
      "r-crit",
      "a-crit-ai-90",
      "a-crit-ai-50",
      "r-med",
      "r-low",
    ]);
  });

  it("gives at most the number that it is asked for, five by default", () => {
    const items = Array.from({ length: 8 }, (_, i) => item(rule(i + 1, "low", `rule-${i}`)));
    const report = reportOf([page(items)]);
    expect(topProblems(report)).toHaveLength(5);
    expect(topProblems(report, 2)).toHaveLength(2);
    expect(topProblems(report, 20)).toHaveLength(8);
  });

  it("counts a rule once for each template: the same rule on several pages and viewports is one problem", () => {
    const a = rule(1, "critical", "alt", { templateKey: "/blog/:slug" });
    const b = rule(2, "critical", "alt", { templateKey: "/blog/:slug" });
    const c = rule(3, "critical", "alt", { templateKey: "/blog/:slug" });
    const other = rule(4, "critical", "alt", { templateKey: "/" });
    const report = reportOf([
      page([item(a)], { url: "https://example.com/blog/a" }),
      page([item(b)], { url: "https://example.com/blog/b" }),
      page([item(c)], { url: "https://example.com/blog/b", viewport: "mobile" }),
      page([item(other)], { url: "https://example.com/" }),
    ]);
    const top = topProblems(report);
    expect(top).toHaveLength(2);
    expect(top.map((p) => p.finding.templateKey)).toEqual(["/blog/:slug", "/"]);
    expect(top[0]?.alsoOn).toBe(2);
    expect(top[1]?.alsoOn).toBe(0);
  });

  it("shows the problem where it ranks best, and says which page and viewport that is", () => {
    const weak = ai(1, "critical", 0.4, "alt");
    const strong = rule(2, "critical", "alt");
    const report = reportOf([
      page([item(weak)], { url: "https://example.com/a" }),
      page([item(strong)], { url: "https://example.com/b", viewport: "mobile" }),
    ]);
    const [only] = topProblems(report);
    expect(only?.finding.id).toBe(strong.id);
    expect(only?.pageUrl).toBe("https://example.com/b");
    expect(only?.viewport).toBe("mobile");
  });

  it("leaves out ignored problems and pages that were not captured", () => {
    const failed = page([], {
      status: "failed",
      screenshot: null,
      score: null,
      band: null,
      error: { code: "UNREACHABLE", message: "m", retryable: true },
    });
    const report = reportOf([
      page([item(rule(1, "critical", "hidden"), { ignored: true }), item(rule(2, "low", "shown"))]),
      failed,
    ]);
    expect(topProblems(report).map((p) => p.finding.ruleKey)).toEqual(["shown"]);
  });

  it("is empty when there is nothing to show", () => {
    expect(topProblems(reportOf([page([])]))).toEqual([]);
  });

  it("keeps the order of the plan when the rest is equal, and gives the same answer every time", () => {
    const report = reportOf([
      page([item(rule(1, "low", "same-a")), item(rule(2, "low", "same-b"))], {
        url: "https://example.com/x",
      }),
      page([item(rule(3, "low", "same-c"))], { url: "https://example.com/y" }),
    ]);
    const once = topProblems(report).map((p) => p.finding.ruleKey);
    expect(topProblems(report).map((p) => p.finding.ruleKey)).toEqual(once);
    expect(once).toEqual(["same-a", "same-b", "same-c"]);
  });

  it("carries the name of the element for the cover", () => {
    const report = reportOf([page([item(rule(1, "low", "r"), { name: "Buy now" })])]);
    expect(topProblems(report)[0]?.name).toBe("Buy now");
  });
});
