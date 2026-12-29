import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// jsdom does not lay a page out, so the order on a narrow screen is read from the style itself: under 900 px the report is
// one column and the picture is put after the problems.
const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");

describe("the report on a narrow screen", () => {
  it("shows the list of problems before the picture", () => {
    const narrow = /@media \(max-width: 900px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(narrow).toMatch(/\.report-columns\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(narrow).toMatch(/\.plate-column\s*\{[^}]*order:\s*2/);
  });
});
