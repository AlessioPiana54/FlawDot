import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePackMarkdown, sourceSha256 } from "../src/parse-pack.js";
import { GENERATED_PACKS } from "../src/pack.generated.js";

// `pack.generated.ts` is made from `packs/*.md` by a script run by hand. These tests fail when someone edits one
// of them and forgets the other, and say how to put it right.
const FIX =
  "run `pnpm --filter @flawdot/analyzer-ai build:packs` and then `pnpm prettier --write` on the generated file";
const PACKS = new URL("../packs/", import.meta.url);
const files = readdirSync(PACKS).filter((name) => name.endsWith(".md"));

describe("the generated packs", () => {
  it("have one entry for each file in packs/, and no other", () => {
    expect(GENERATED_PACKS.map((entry) => `${entry.pack.id}.md`).sort()).toEqual([...files].sort());
  });

  it.each(files)("match the text of %s", (name) => {
    const source = readFileSync(new URL(name, PACKS), "utf8");
    const entry = GENERATED_PACKS.find((one) => `${one.pack.id}.md` === name);

    expect(entry?.sourceSha256, `${name} changed: ${FIX}`).toBe(sourceSha256(source));
    expect(entry?.pack, `the parser changed: ${FIX}`).toEqual(parsePackMarkdown(source));
  });
});
