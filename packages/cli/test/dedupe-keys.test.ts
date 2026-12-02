import { aiAnalyzers } from "@flawdot/analyzer-ai";
import { AI_AXE_EQUIVALENTS } from "@flawdot/core-model";
import axe from "axe-core";
import { describe, expect, it } from "vitest";

// The table of the kernel says which rule keys of the AI mean the same as which rules of axe. The kernel cannot see the
// packs or axe (A1), so the root of composition checks that every name in the table is a real one: a key that was
// renamed in a pack, or an id that axe does not have, would stop dropping duplicates without any test failing.
describe("the table of AI and axe rules that say the same thing", () => {
  const aiKeys = new Set(aiAnalyzers.flatMap((analyzer) => [...analyzer.ruleKeys]));
  const axeIds = new Set(axe.getRules().map((rule) => rule.ruleId));

  it.each([...AI_AXE_EQUIVALENTS.keys()])("has a key of the AI that exists: %s", (key) => {
    expect(aiKeys.has(key)).toBe(true);
  });

  it.each(
    [...AI_AXE_EQUIVALENTS].flatMap(([key, ids]) => [...ids].map((id) => [key, id] as const)),
  )("pairs %s with an id of axe that exists: %s", (_key, id) => {
    expect(axeIds.has(id)).toBe(true);
  });

  it("does not pair a key of the AI with the rule of another analyzer", () => {
    // An AI key is in the table only for the analyzer whose pack states it: the three packs do not share keys.
    const owners = [...AI_AXE_EQUIVALENTS.keys()].map(
      (key) => aiAnalyzers.filter((analyzer) => analyzer.ruleKeys.has(key)).length,
    );

    expect(owners.every((count) => count === 1)).toBe(true);
  });
});
