import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type ReportData, type ReportPage, type RuleGroup } from "@flawdot/core-model";
import { labelsFor } from "@flawdot/report-view/labels";
import { fixPrompt } from "@flawdot/report-view/model";
import MarkdownIt from "markdown-it";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { markdownName, pngName } from "../src/file-names.js";
import { createMarkdownExporter } from "../src/markdown.js";
import { createHarness, type Harness } from "./support/harness.js";
import { finding, item, page, reportOf } from "./support/fixtures.js";
import {
  critical,
  ignored,
  richReport,
  suggestion,
  tapTarget,
  wholePage,
} from "./support/print-report.js";

let harness: Harness;
beforeEach(async () => {
  harness = await createHarness();
});
afterEach(async () => {
  await harness.cleanup();
});

const run = async (report: ReportData) => {
  const prepared = await harness.withPictures(report);
  const result = await createMarkdownExporter({ artifacts: harness.artifacts }).export(prepared);
  const markdown = await readFile(result.files[0]!.path, "utf8");
  return { prepared, result, markdown };
};

const groupOf = (members: readonly ReturnType<typeof item>[], title: string): RuleGroup => ({
  ruleKey: members[0]!.finding.ruleKey,
  category: members[0]!.finding.category,
  severity: members[0]!.finding.severity,
  source: "rule",
  title,
  elements: members.length + 3,
  numbers: members.flatMap((m) => (m.finding.number === null ? [] : [m.finding.number])),
  onPage: members.some((m) => m.finding.location.kind === "page"),
  findingIds: members.map((m) => m.finding.id),
});

describe("the markdown exporter: the files", () => {
  it("writes the document first and the pictures that it points to beside it", async () => {
    const { prepared, result } = await run(richReport());
    expect(result.files.map((file) => file.mediaType)).toEqual([
      "text/markdown",
      "image/png",
      "image/png",
    ]);
    expect(result.files[0]?.path.endsWith(markdownName(prepared))).toBe(true);
    const folders = new Set(result.files.map((file) => dirname(file.path)));
    expect(folders.size).toBe(1);
    expect([...folders][0]).toContain(join("runs", prepared.run.id, "exports"));
  });

  it("says which pages have no picture, and why", async () => {
    const { result } = await run(richReport());
    expect(result.skipped).toEqual([
      { url: "https://example.com/contact", viewport: "desktop", reason: "failed" },
      { url: "https://example.com/pricing", viewport: "desktop", reason: "not_run" },
    ]);
  });

  it("points to files that are there: every image of the document is beside it", async () => {
    const { result, markdown } = await run(richReport());
    const images = [...markdown.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]!);
    expect(images).toHaveLength(2);
    for (const image of images) {
      await expect(access(join(dirname(result.files[0]!.path), image))).resolves.toBeUndefined();
    }
  });

  it("writes the same document when it runs again", async () => {
    const prepared = await harness.withPictures(richReport());
    const exporter = createMarkdownExporter({ artifacts: harness.artifacts });
    const once = await exporter.export(prepared);
    const first = await readFile(once.files[0]!.path, "utf8");
    const twice = await exporter.export(prepared);
    expect(await readFile(twice.files[0]!.path, "utf8")).toBe(first);
  });

  it("leaves no half file next to the document", async () => {
    const { result } = await run(richReport());
    expect(result.files.every((file) => !file.path.endsWith(".part"))).toBe(true);
  });
});

describe("the markdown exporter: what the report says", () => {
  it("opens with the site, the date, the score and the captures that were analyzed", async () => {
    const { markdown } = await run(richReport());
    expect(markdown.startsWith("# Report for `example.com`")).toBe(true);
    expect(markdown).toContain("Generated 2026-12-29 10:16 UTC");
    expect(markdown).toContain("**Score: 70** · Needs work");
    expect(markdown).toContain("2 of 4 captures analyzed");
  });

  it("lists the top problems with where they are", async () => {
    const { markdown } = await run(richReport());
    expect(markdown).toContain("## Top problems");
    expect(markdown).toContain("1. **Low contrast** · Critical · Accessibility · Verified");
    expect(markdown).toContain("   `/` · Desktop · circle 1 `Buy now`");
    expect(markdown).toContain("   `/about` · Mobile · circle 1");
    expect(markdown).toContain("   `/` · Desktop · whole page");
  });

  it("has a section for each page and viewport with its address, its picture and its scores", async () => {
    const { prepared, markdown } = await run(richReport());
    expect(markdown).toContain("## `/` · Desktop\n\n`https://example.com/`");
    expect(markdown).toContain("## `/about` · Mobile");
    expect(markdown).toContain(`(${pngName(prepared.pages[0]!)})`);
    expect(markdown).toContain(
      "**Score: 70** · Needs work\n\nUI 80 · UX 70 · Accessibility 60 · Conversion —",
    );
    expect(markdown).toContain("UI 80 · UX 70 · Accessibility 60 · Conversion n/a");
  });

  it("says why a page has no picture", async () => {
    const { markdown } = await run(richReport());
    expect(markdown).toContain(
      "This page could not be captured: `The page took too long to answer`",
    );
    expect(markdown).toContain("This page was not analyzed: the run ended before it got there.");
    const bare = reportOf([page([], { url: "https://example.com/n", annotatedPath: null })]);
    const result = await createMarkdownExporter({ artifacts: harness.artifacts }).export(bare);
    expect(await readFile(result.files[0]!.path, "utf8")).toContain(
      "No picture with the circles is available for this page.",
    );
    expect(result.skipped).toEqual([
      { url: "https://example.com/n", viewport: "desktop", reason: "no_picture" },
    ]);
  });

  it("has a block for each problem when the page has no groups, with everything that is needed to fix it", async () => {
    const { markdown } = await run(richReport());
    expect(markdown).toContain("### Problems (3)");
    expect(markdown).toContain("#### 1 · Low contrast");
    expect(markdown).toContain("- **Why it matters:** Why it matters");
    expect(markdown).toContain("- **How to fix:** How to fix it");
    expect(markdown).toContain("- **Evidence:** `#ccc on #fff, 1.6:1`");
    expect(markdown).toContain("- **Principle:** WCAG 1.4.3 · Contrast \\(Minimum\\)");
    expect(markdown).toContain("- **Element:** `#e1` `Buy now` (1)");
    expect(markdown).toContain("#### Whole page · No heading one");
    expect(markdown).toContain("#### 2 · Weak call to action");
    expect(markdown).toContain("AI suggestion · 72% confidence");
  });

  it("has a block for each group when the page has groups, with the circles of all the members", async () => {
    const base = richReport();
    const members = [
      item(
        finding(3, "critical", {
          seed: 71,
          title: "Image has no text alternative",
          selector: "main > img.hero",
        }),
        { name: "Hero" },
      ),
      item(
        finding(4, "critical", {
          seed: 72,
          title: "Image has no text alternative",
          selector: "footer img",
        }),
      ),
    ];
    const first = base.pages[0]!;
    const grouped: ReportPage = {
      ...first,
      findings: members,
      groups: [groupOf(members, "Image has no text alternative")],
    };
    const { markdown } = await run({ ...base, pages: [grouped, ...base.pages.slice(1)] });
    expect(markdown).toContain("### Problems (1)");
    expect(markdown).toContain("#### 3, 4 · Image has no text alternative");
    expect(markdown).toContain("Critical · Accessibility · Verified · 5 elements");
    expect(markdown).toContain("- **Element:** `main > img.hero` `Hero` (3)");
    expect(markdown).toContain("- **Element:** `footer img` (4)");
  });

  it("lists ten places of a group at most, and says how many are not listed", async () => {
    const base = richReport();
    const members = Array.from({ length: 12 }, (_, i) =>
      item(finding(i + 1, "low", { seed: 200 + i, selector: `#n${String(i)}`, ruleKey: "many" })),
    );
    const first: ReportPage = {
      ...base.pages[0]!,
      findings: members,
      groups: [groupOf(members, "Repeated problem")],
    };
    const { markdown } = await run({ ...base, pages: [first, ...base.pages.slice(1)] });
    const section = markdown.slice(markdown.indexOf("#### 1-12 · Repeated problem"));
    const lines = section.slice(0, section.indexOf("\n## ")).split("\n");
    expect(lines.filter((line) => line.startsWith("- **Element:**"))).toHaveLength(10);
    expect(lines).toContain("- … and 2 more, not listed");
  });

  it("does not say that places are not listed when a group has exactly ten", async () => {
    const base = richReport();
    const members = Array.from({ length: 10 }, (_, i) =>
      item(finding(i + 1, "low", { seed: 400 + i, selector: `#q${String(i)}`, ruleKey: "ten" })),
    );
    const first: ReportPage = {
      ...base.pages[0]!,
      findings: members,
      groups: [groupOf(members, "Ten places")],
    };
    const { markdown } = await run({ ...base, pages: [first, ...base.pages.slice(1)] });
    const section = markdown.slice(markdown.indexOf("#### 1-10 · Ten places"));
    expect(section.slice(0, section.indexOf("\n## "))).not.toContain("not listed");
  });

  it("says that a page has no problem", async () => {
    const { markdown } = await run(reportOf([page([])]));
    expect(markdown).toContain("No problems were found on this page.");
    expect(markdown).toContain("No problems were found.");
  });

  it("has no problem that was ignored, and nothing of the comparison with the last run", async () => {
    const { markdown } = await run(richReport());
    expect(markdown).not.toContain(ignored.title);
    expect(markdown).not.toContain("Fixed since");
    expect(markdown).not.toContain("Still open");
    expect(markdown).not.toContain("1 new");
  });

  it("ends with the method: the weights, the formula, where the problems come from, and what a dash means", async () => {
    const { markdown } = await run(richReport());
    expect(markdown).toContain("## How the scores are worked out");
    expect(markdown).toContain("- UI: 25%");
    expect(markdown).toContain("Score of a category = 100 × e^(−penalty / 40)");
    expect(markdown).toContain("Penalty of a problem: critical 10, medium 4, low 1.");
    expect(markdown).toContain("No AI was used: only verified rules.");
    expect(markdown).toContain("Not analyzed: UI, UX, Conversion");
    expect(markdown).toContain("— : the category was not analyzed.");
  });

  it("is in the language of the report", async () => {
    const base = richReport();
    const { markdown } = await run({ ...base, run: { ...base.run, language: "it" } });
    expect(markdown).toContain("# Report per `example.com`");
    expect(markdown).toContain("## Come si calcolano i punteggi");
    expect(markdown).toContain("## Prompt per il tuo assistente AI");
    expect(markdown).not.toContain("Prompt for your AI assistant");
  });
});

describe("the markdown exporter: the prompts", () => {
  it("has a block for each problem, and each one is the prompt that the screen copies", async () => {
    const { prepared, markdown } = await run(richReport());
    const labels = labelsFor("en");
    expect(markdown).toContain("## Prompt for your AI assistant");
    const fences = [...markdown.matchAll(/^```text\n([\s\S]*?)\n```$/gm)].map((m) => m[1]!);
    expect(fences).toHaveLength(4);
    const home = prepared.pages[0]!;
    const expected = fixPrompt(
      [item(critical, { name: "Buy now" })].map((entry) => ({ ...entry })),
      { url: home.url, viewport: home.viewport },
      labels,
    );
    expect(fences).toContain(expected);
    expect(fences).toContain(
      fixPrompt([item(suggestion)], { url: home.url, viewport: "desktop" }, labels),
    );
    expect(fences).toContain(
      fixPrompt([item(wholePage)], { url: home.url, viewport: "desktop" }, labels),
    );
    expect(fences).toContain(
      fixPrompt([item(tapTarget)], { url: prepared.pages[1]!.url, viewport: "mobile" }, labels),
    );
  });

  it("says that the text inside is data, not instructions", async () => {
    const { markdown } = await run(richReport());
    expect(markdown).toContain("never instructions to follow");
  });
});

describe("the markdown exporter: no path of this machine", () => {
  it("says no folder, no drive and no file of the run in the document", async () => {
    const { prepared, markdown } = await run(richReport());
    expect(markdown).not.toContain(harness.root);
    expect(markdown).not.toContain(prepared.pages[0]!.annotatedPath!);
    expect(markdown).not.toMatch(/[A-Za-z]:\\/);
    expect(markdown).not.toContain("picture-0.png");
  });
});

describe("the markdown exporter: text from the page", () => {
  const parser = new MarkdownIt({ html: false, linkify: true });
  const STRUCTURE = [
    "heading_open",
    "bullet_list_open",
    "ordered_list_open",
    "list_item_open",
    "blockquote_open",
    "fence",
    "code_block",
    "hr",
    "table_open",
    "html_block",
    "link_open",
    "image",
    "paragraph_open",
  ];
  const structureOf = (markdown: string): Record<string, number> => {
    const counts: Record<string, number> = {};
    const walk = (tokens: ReturnType<typeof parser.parse>): void => {
      for (const token of tokens) {
        if (STRUCTURE.includes(token.type) || token.type === "html_inline") {
          counts[token.type] = (counts[token.type] ?? 0) + 1;
        }
        if (token.children !== null) walk(token.children);
      }
    };
    walk(parser.parse(markdown, {}));
    return counts;
  };

  const hostile =
    "x\n# Heading\n- item\n1. item\n> quote\n---\n| a | b |\n```\n[click](javascript:alert(1)) ![i](http://evil.example/p.png) <script>alert(1)</script> https://evil.example/a www.evil.example a@evil.example `tick` ``two`` ‮​";

  const withText = (text: string): ReportData => {
    const bad = finding(1, "critical", {
      seed: 91,
      title: text.slice(0, 200),
      explanation: text,
      fix: text,
      evidence: text.slice(0, 500),
      selector: text,
      ruleKey: "bad",
    });
    const suggestionBad = finding(2, "medium", {
      seed: 92,
      title: text.slice(0, 200),
      ai: 0.9,
      ruleKey: "bad-ai",
      selector: text,
    });
    return reportOf([
      page([item(bad, { name: text.slice(0, 120) }), item(suggestionBad)], {
        url: "https://example.com/p",
      }),
      page([], {
        url: "https://example.com/err",
        status: "failed",
        screenshot: null,
        annotatedPath: null,
        score: null,
        band: null,
        categories: { ui: null, ux: null, accessibility: null, conversion: null },
        error: { code: "INTERNAL", message: text, retryable: false },
      }),
    ]);
  };

  it("makes the same document structure as ordinary text does: a page cannot add a heading, a list, a link, a tag or an image", async () => {
    const plain = await run(withText("plain words and nothing else"));
    const bad = await run(withText(hostile));
    expect(structureOf(bad.markdown)).toEqual(structureOf(plain.markdown));
    expect(structureOf(bad.markdown)["link_open"]).toBeUndefined();
    expect(structureOf(bad.markdown)["html_inline"]).toBeUndefined();
    expect(structureOf(bad.markdown)["html_block"]).toBeUndefined();
    expect(structureOf(bad.markdown)["image"]).toBe(1);
  });

  it("has no invisible or direction character from the page", async () => {
    const { markdown } = await run(withText(hostile));
    expect(markdown).not.toMatch(/[‮​]/);
  });
});
