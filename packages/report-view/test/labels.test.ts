import { DEFAULT_THEME } from "@flawdot/annotation/browser";
import { describe, expect, it } from "vitest";
import { fmt } from "../src/format.js";
import { labelsFor } from "../src/labels/index.js";
import { en } from "../src/labels/en.js";
import { it as italian } from "../src/labels/it.js";

const leaves = (value: unknown, path = ""): [string, string][] =>
  typeof value === "string"
    ? [[path, value]]
    : Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
        leaves(child, path === "" ? key : `${path}.${key}`),
      );

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

describe("the report texts", () => {
  it("have the same keys in English and Italian, with no empty text", () => {
    const english = leaves(en);
    const ital = leaves(italian);
    expect(ital.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [key, text] of [...english, ...ital]) {
      expect(text.trim(), key).not.toBe("");
    }
  });

  it("have the same placeholders in both languages", () => {
    const ital = new Map(leaves(italian));
    for (const [key, text] of leaves(en)) {
      expect(placeholders(ital.get(key) ?? ""), key).toEqual(placeholders(text));
    }
  });

  it("name the severities with the words that the PNG legend uses", () => {
    expect(en.severity).toEqual(DEFAULT_THEME.legend.labels.en);
    expect(italian.severity).toEqual(DEFAULT_THEME.legend.labels.it);
  });

  it("are chosen by the language of the report", () => {
    expect(labelsFor("en")).toBe(en);
    expect(labelsFor("it")).toBe(italian);
  });
});

describe("fmt", () => {
  it("fills the placeholders and leaves the unknown ones as they are", () => {
    expect(fmt("{n} of {total}, {other}", { n: 3, total: "ten" })).toBe("3 of ten, {other}");
  });

  it("does not read $ patterns in the values", () => {
    expect(fmt("Title: {title}", { title: "$& costs $1" })).toBe("Title: $& costs $1");
  });
});
