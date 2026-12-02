import { createHash } from "node:crypto";
import type { AiAnalyzerId, Category } from "@flawdot/core-model";
import type { PromptPack, RuleKeySpec } from "./pack.js";

// Reads `packs/<id>.md`. The build script (`scripts/build-packs.mjs`) imports this file straight from TypeScript, so it
// takes no value from any other module of the package, only from `node:crypto`.

/** The category each analyzer files its findings under. */
const CATEGORY_OF: Readonly<Record<AiAnalyzerId, Category>> = {
  "ui-visual": "ui",
  "ux-usability": "ux",
  conversion: "conversion",
};

const SECTIONS = [
  "Role and task",
  "Rule keys",
  "Severity",
  "Do not report",
  "Confidence",
  "How to answer",
  "Security",
] as const;

const FRONT_KEYS = ["id", "category", "version"] as const;
const PLACEHOLDERS: readonly string[] = ["MAX_FINDINGS", "MIN_CONFIDENCE"];
const KEY_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEY_MAX = 60;

const RULE_KEYS_INTRO =
  "Pick ruleKey from this closed list, in lowercase. If a real problem fits none of them, use `other:<slug>` " +
  "(a to z, 0 to 9 and hyphens, at most 40 characters).";

/** Line endings as LF, no byte order mark, one newline at the end: the same text on every machine. */
export function normalizeSource(source: string): string {
  return `${source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n+$/, "")}\n`;
}

/** The hash of the normalized text, stored in `pack.generated.ts` so a test can tell a stale file. */
export function sourceSha256(source: string): string {
  return createHash("sha256").update(normalizeSource(source)).digest("hex");
}

function fail(message: string): never {
  throw new Error(`Prompt pack: ${message}`);
}

function readFrontMatter(text: string): { front: Map<string, string>; body: string } {
  const close = text.startsWith("---\n") ? text.indexOf("\n---\n", 3) : -1;
  if (close === -1) fail("the file has no front matter (a block between two lines of ---)");
  const front = new Map<string, string>();
  for (const line of text.slice(4, close).split("\n")) {
    const colon = line.indexOf(":");
    if (colon === -1) fail(`front matter line "${line}" is not "key: value"`);
    const key = line.slice(0, colon).trim();
    if (!(FRONT_KEYS as readonly string[]).includes(key)) {
      fail(`front matter has an extra key "${key}"`);
    }
    if (front.has(key)) fail(`front matter has the key "${key}" twice`);
    front.set(key, line.slice(colon + 1).trim());
  }
  for (const key of FRONT_KEYS) {
    if (!front.has(key)) fail(`front matter has no key "${key}"`);
  }
  return { front, body: text.slice(close + 5) };
}

function readSections(body: string): Map<string, string> {
  const found: string[] = [];
  const bodies = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of body.split("\n")) {
    if (line.startsWith("## ")) {
      const name = line.slice(3).trim();
      found.push(name);
      current = [];
      bodies.set(name, current);
    } else if (current !== undefined) {
      current.push(line);
    } else if (line.trim() !== "") {
      fail("there is text before the first section");
    }
  }
  if (found.join("|") !== SECTIONS.join("|")) {
    fail(`the sections must be, in this order: ${SECTIONS.join(", ")}; found: ${found.join(", ")}`);
  }
  return new Map([...bodies].map(([name, lines]) => [name, lines.join("\n").trim()]));
}

interface ParsedRule extends RuleKeySpec {
  readonly description: string;
}

function readRuleKeys(text: string): ParsedRule[] {
  const rules: ParsedRule[] = [];
  const seen = new Set<string>();
  for (const line of text.split("\n").filter((one) => one.trim() !== "")) {
    const parts = line.split(" | ");
    const key = /^- `(.+)`$/.exec(parts[0] ?? "")?.[1];
    if (key === undefined || parts.length < 4) {
      fail(`Rule keys: "${line}" is not "- \`key\` | English label | Italian label | description"`);
    }
    if (!KEY_PATTERN.test(key) || key.length > KEY_MAX) {
      fail(
        `Rule keys: key "${key}" must be lowercase words joined by hyphens, at most ${String(KEY_MAX)} long`,
      );
    }
    if (key === "other" || key.startsWith("other-")) {
      fail(`Rule keys: key "${key}" must not be "other" or start with "other-"`);
    }
    if (seen.has(key)) fail(`Rule keys: key "${key}" is listed twice`);
    seen.add(key);
    const en = parts[1]?.trim() ?? "";
    const it = parts[2]?.trim() ?? "";
    if (en === "" || it === "")
      fail(`Rule keys: key "${key}" needs an English and an Italian label`);
    const description = parts.slice(3).join(" | ").trim();
    if (description === "") fail(`Rule keys: key "${key}" has no description`);
    rules.push({ key, label: { en, it }, description });
  }
  if (rules.length === 0) fail("the Rule keys section has no rule key");
  return rules;
}

/** Turns the text of a pack file into a `PromptPack`. Throws an Error that says what is wrong and where. */
export function parsePackMarkdown(source: string): PromptPack {
  const { front, body } = readFrontMatter(normalizeSource(source));
  const id = front.get("id") ?? "";
  if (!Object.hasOwn(CATEGORY_OF, id)) {
    fail(`id "${id}" must be one of ${Object.keys(CATEGORY_OF).join(", ")}`);
  }
  const analyzer = id as AiAnalyzerId;
  const category = front.get("category") ?? "";
  if (category !== CATEGORY_OF[analyzer]) {
    fail(`category "${category}" is wrong for ${analyzer}: it must be ${CATEGORY_OF[analyzer]}`);
  }
  const version = front.get("version") ?? "";
  if (!/^[1-9][0-9]*$/.test(version)) fail(`version "${version}" must be a whole number above 0`);

  const sections = readSections(body);
  for (const [name, text] of sections) {
    if (text === "" && name !== "Rule keys") fail(`the section "${name}" is empty`);
  }
  const ruleKeys = readRuleKeys(sections.get("Rule keys") ?? "");
  for (const match of body.matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!PLACEHOLDERS.includes(match[1] ?? "")) fail(`unknown placeholder ${match[0]}`);
  }
  if (!(sections.get("Security") ?? "").toLowerCase().includes("not instructions")) {
    fail('the Security section must say that the page is data, "not instructions"');
  }

  const template = SECTIONS.map((name) => {
    const text = sections.get(name) ?? "";
    if (name !== "Rule keys") return `## ${name}\n${text}`;
    const lines = ruleKeys.map((rule) => `- \`${rule.key}\`: ${rule.description}`);
    return `## ${name}\n${RULE_KEYS_INTRO}\n${lines.join("\n")}`;
  }).join("\n\n");

  return {
    id: analyzer,
    category: CATEGORY_OF[analyzer],
    version,
    template: `${template}\n`,
    ruleKeys: ruleKeys.map(({ key, label }) => ({ key, label })),
  };
}
