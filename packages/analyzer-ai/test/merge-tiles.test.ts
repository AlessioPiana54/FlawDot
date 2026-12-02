import type { FindingDraft } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { mergeTileDrafts } from "../src/merge-tiles.js";
import { draft } from "./support/drafts.js";

const titles = (drafts: FindingDraft[]): string[] => drafts.map((one) => one.title);

describe("mergeTileDrafts", () => {
  it("gives nothing back when there is nothing to merge", () => {
    expect(mergeTileDrafts([])).toEqual([]);
    expect(mergeTileDrafts([[], []])).toEqual([]);
  });

  it("keeps the drafts of one tile as they are, in order", () => {
    const tile = [draft({ mark: 1, title: "one" }), draft({ mark: 2, title: "two" })];

    expect(mergeTileDrafts([tile])).toEqual(tile);
  });

  it("makes one problem of the same element and rule seen in two tiles, keeping the one with more confidence", () => {
    const first = draft({ mark: 2, confidence: 0.6, title: "from the first tile" });
    const second = draft({ mark: 2, confidence: 0.9, title: "from the second tile" });

    expect(titles(mergeTileDrafts([[first], [second]]))).toEqual(["from the second tile"]);
  });

  it("keeps the earlier tile when the confidence is the same", () => {
    const first = draft({ mark: 2, title: "first" });
    const second = draft({ mark: 2, title: "second" });

    expect(titles(mergeTileDrafts([[first], [second]]))).toEqual(["first"]);
  });

  it("keeps the place of the first sighting, even when a later tile has the better draft", () => {
    const merged = mergeTileDrafts([
      [draft({ mark: 1, title: "a" }), draft({ mark: 2, confidence: 0.5, title: "b-early" })],
      [draft({ mark: 2, confidence: 0.9, title: "b-late" }), draft({ mark: 3, title: "c" })],
    ]);

    expect(titles(merged)).toEqual(["a", "b-late", "c"]);
  });

  it("compares a later draft with the best one so far, not with the first one", () => {
    const merged = mergeTileDrafts([
      [draft({ mark: 2, confidence: 0.5, title: "weak" })],
      [draft({ mark: 2, confidence: 0.9, title: "best" })],
      [draft({ mark: 2, confidence: 0.7, title: "in between" })],
    ]);

    expect(titles(merged)).toEqual(["best"]);
  });

  it("merges two drafts of one tile that name the same element and rule, as the fingerprint would not tell them apart", () => {
    const merged = mergeTileDrafts([
      [
        draft({ mark: 1, confidence: 0.4, title: "x" }),
        draft({ mark: 1, confidence: 0.8, title: "y" }),
      ],
    ]);

    expect(titles(merged)).toEqual(["y"]);
  });

  it("does not merge another element, another rule or another category", () => {
    const merged = mergeTileDrafts([
      [draft({ mark: 1 }), draft({ mark: 2 }), draft({ mark: 1, ruleKey: "crowded-layout" })],
      [draft({ mark: 1 }), draft({ mark: 2 })],
    ]);

    expect(merged).toHaveLength(3);
  });

  it("merges the problems of the whole page that have the same rule", () => {
    const merged = mergeTileDrafts([
      [draft({ mark: null, title: "p1" })],
      [draft({ mark: null, confidence: 0.9, title: "p2" })],
    ]);

    expect(titles(merged)).toEqual(["p2"]);
  });

  it("does not confuse a problem of the whole page with one of an element", () => {
    expect(mergeTileDrafts([[draft({ mark: null })], [draft({ mark: 1 })]])).toHaveLength(2);
  });

  it("leaves the drafts of a rule alone, because only the AI sees the same thing twice", () => {
    const rule = draft({ kind: "rule" });

    expect(mergeTileDrafts([[rule], [rule]])).toHaveLength(2);
  });

  it("does not change what it is given", () => {
    const tiles = [
      [draft({ mark: 1, title: "a" })],
      [draft({ mark: 1, confidence: 0.9, title: "b" })],
    ];
    const copy = structuredClone(tiles);

    mergeTileDrafts(tiles);

    expect(tiles).toEqual(copy);
  });
});
