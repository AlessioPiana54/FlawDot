import { describe, expect, it } from "vitest";
import {
  FlawDotError,
  analysisPlanSchema,
  pagesPlan,
  singlePagePlan,
  type PageTarget,
  type ViewportName,
} from "../src/index.js";

// The pages of a router with a hash (`#/about`) are pages of their own in a plan, as discovery finds them.

const options = {
  viewports: ["desktop"] as ViewportName[],
  language: "en" as const,
  ai: { kind: "none" as const },
};
const target = (url: string, templateKey: string): PageTarget => ({
  url,
  templateKey,
  templateSize: 1,
});

describe("plans with the routes of a router with a hash", () => {
  it("takes two routes of a site as two pages", () => {
    const plan = pagesPlan(
      [
        target("https://spa.example/", "/"),
        target("https://spa.example/#/about", "/#/about"),
        target("https://spa.example/#!/pricing/", "/#!/pricing"),
      ],
      options,
    );
    expect(plan.pages.map((page) => page.url)).toEqual([
      "https://spa.example/",
      "https://spa.example/#/about",
      "https://spa.example/#!/pricing",
    ]);
    expect(analysisPlanSchema.safeParse(plan).success).toBe(true);
  });

  it("still refuses the same route twice, and a place in the page beside the page itself", () => {
    for (const pages of [
      [target("https://spa.example/#/a", "/#/a"), target("https://spa.example/#/a/", "/#/a")],
      [target("https://spa.example/x", "/x"), target("https://spa.example/x#top", "/x")],
      [target("https://spa.example/", "/"), target("https://spa.example/#/", "/")],
    ]) {
      let error: unknown;
      try {
        pagesPlan(pages, options);
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(FlawDotError);
      expect((error as FlawDotError).message).toContain("A page appears twice");
    }
  });

  it("gives a page alone the template of its path and its route", () => {
    expect(singlePagePlan("https://spa.example/#/about/", options).pages).toEqual([
      { url: "https://spa.example/#/about", templateKey: "/#/about", templateSize: 1 },
    ]);
    expect(singlePagePlan("https://spa.example/app#!/x", options).pages[0]?.templateKey).toBe(
      "/app/#!/x",
    );
    expect(singlePagePlan("https://spa.example/docs#intro", options).pages).toEqual([
      { url: "https://spa.example/docs", templateKey: "/docs", templateSize: 1 },
    ]);
  });
});
