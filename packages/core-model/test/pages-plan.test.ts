import { describe, expect, it } from "vitest";
import {
  FlawDotError,
  analysisPlanSchema,
  pagesPlan,
  type PageTarget,
  type ViewportName,
} from "../src/index.js";

const options = {
  viewports: ["desktop", "mobile"] as ViewportName[],
  language: "en" as const,
  ai: { kind: "none" as const },
};

const target = (url: string, templateKey = "/", templateSize = 1): PageTarget => ({
  url,
  templateKey,
  templateSize,
});

const invalid = (pages: readonly PageTarget[], extra = options): FlawDotError => {
  try {
    pagesPlan(pages, extra);
  } catch (error) {
    if (error instanceof FlawDotError) return error;
    throw error;
  }
  throw new Error("expected pagesPlan to throw");
};

describe("pagesPlan: pages that were chosen become a plan", () => {
  it("builds a plan that the plan schema accepts and keeps the template of each page", () => {
    const plan = pagesPlan(
      [
        target("https://shop.example/", "/"),
        target("https://shop.example/products/shoes", "/products/:slug", 12),
      ],
      { viewports: ["tablet"], language: "it", ai: { kind: "subscription" } },
    );

    expect(analysisPlanSchema.safeParse(plan).success).toBe(true);
    expect(plan).toEqual({
      projectOrigin: "https://shop.example",
      pages: [
        { url: "https://shop.example/", templateKey: "/", templateSize: 1 },
        {
          url: "https://shop.example/products/shoes",
          templateKey: "/products/:slug",
          templateSize: 12,
        },
      ],
      viewports: ["tablet"],
      language: "it",
      ai: { kind: "subscription" },
    });
  });

  it("writes each address one way and drops the fragment, like a plan of one page", () => {
    const plan = pagesPlan([target("  HTTP://Example.COM#top  ")], options);
    expect(plan.pages[0]?.url).toBe("http://example.com/");
  });

  it("takes the origin of the first page, with the port of a local site", () => {
    const plan = pagesPlan([target("http://localhost:3000/a", "/a")], options);
    expect(plan.projectOrigin).toBe("http://localhost:3000");
  });

  it("refuses a plan with no page as INVALID_INPUT", () => {
    expect(invalid([]).code).toBe("INVALID_INPUT");
  });

  it("refuses the same page twice, whatever the spelling", () => {
    const error = invalid([target("http://a.example"), target("HTTP://A.example/#top")]);
    expect(error.code).toBe("INVALID_INPUT");
  });

  it("refuses pages of two sites, because a project is one site", () => {
    const error = invalid([target("http://a.example/"), target("http://b.example/x", "/x")]);
    expect(error.code).toBe("INVALID_INPUT");
  });

  it.each([
    ["an address with a password", "https://user:secret@a.example/"],
    ["a file address", "file:///etc/passwd"],
    ["a text that is not an address", "not a url"],
  ])("refuses %s as INVALID_INPUT and does not repeat it", (_label, url) => {
    const error = invalid([target(url)]);
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).not.toContain("secret");
  });

  it("refuses no viewport and a viewport twice", () => {
    expect(invalid([target("http://a.example/")], { ...options, viewports: [] }).code).toBe(
      "INVALID_INPUT",
    );
    expect(
      invalid([target("http://a.example/")], { ...options, viewports: ["desktop", "desktop"] })
        .code,
    ).toBe("INVALID_INPUT");
  });
});
