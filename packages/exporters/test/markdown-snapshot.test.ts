import { readFile } from "node:fs/promises";
import type { ReportData, ReportPage, RuleGroup } from "@flawdot/core-model";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMarkdownExporter } from "../src/markdown.js";
import { createHarness, type Harness } from "./support/harness.js";
import { finding, item } from "./support/fixtures.js";
import { richReport } from "./support/print-report.js";

let harness: Harness;
beforeEach(async () => {
  harness = await createHarness();
});
afterEach(async () => {
  await harness.cleanup();
});

/** The report of a fixed run, with the first page made of one rule that is found in two places. */
function fixedReport(language: "en" | "it"): ReportData {
  const base = richReport();
  const members = [
    item(
      finding(3, "critical", {
        seed: 71,
        title: "Image has no text alternative",
        ruleKey: "image-alt",
        selector: "main > img.hero",
      }),
      { name: "Hero" },
    ),
    item(
      finding(4, "critical", {
        seed: 72,
        title: "Image has no text alternative",
        ruleKey: "image-alt",
        selector: "footer img",
      }),
    ),
  ];
  const group: RuleGroup = {
    ruleKey: "image-alt",
    category: "accessibility",
    severity: "critical",
    source: "rule",
    title: "Image has no text alternative",
    elements: 5,
    numbers: [3, 4],
    onPage: false,
    findingIds: members.map((member) => member.finding.id),
  };
  const first: ReportPage = { ...base.pages[0]!, findings: members, groups: [group] };
  return { ...base, run: { ...base.run, language }, pages: [first, ...base.pages.slice(1)] };
}

/** The document of a run, with the folder of this machine taken out of it (there is none, and this proves it). */
async function written(language: "en" | "it"): Promise<string> {
  const prepared = await harness.withPictures(fixedReport(language));
  const result = await createMarkdownExporter({ artifacts: harness.artifacts }).export(prepared);
  return (await readFile(result.files[0]!.path, "utf8")).replaceAll("\r\n", "\n");
}

describe("the markdown report of a fixed report", () => {
  it("is the same in English as the file that was read and accepted", async () => {
    await expect(await written("en")).toMatchFileSnapshot("snapshots/report-en.md");
  });

  it("is the same in Italian as the file that was read and accepted", async () => {
    await expect(await written("it")).toMatchFileSnapshot("snapshots/report-it.md");
  });

  it("has the same structure in both languages", async () => {
    const lines = (text: string): string[] =>
      text
        .split("\n")
        .map((line) => (/^(#+) /.exec(line)?.[1] ?? "") + (line.startsWith("```") ? "```" : ""));
    expect(lines(await written("it"))).toEqual(lines(await written("en")));
  });
});
