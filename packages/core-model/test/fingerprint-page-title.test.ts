import { describe, expect, it } from "vitest";
import { fingerprint, type FingerprintInput } from "../src/index.js";

// Two problems of one page with the same rule key are two problems (ADR-0002, 2026-12-29). Reference values are computed
// outside the code: sha256 of the parts written as "<length>:<text>".
const page: FingerprintInput = {
  templateKey: "/blog/:slug",
  viewport: "desktop",
  category: "ui",
  ruleKey: "weak-visual-hierarchy",
  location: { kind: "page" },
};

describe("the identity of a problem of the whole page", () => {
  it("is what it always was when there is no title, so no saved value moves", () => {
    expect(fingerprint(page)).toBe(
      "fc58379ab0214ed76953657e874f804f0e6dbe7824a6742b0f12f4bd2310f8ee",
    );
  });

  it("adds the title as one more part, and matches the reference value", () => {
    expect(fingerprint({ ...page, title: "The heading is vague" })).toBe(
      "e59bb52f1064e3ca167fca2f77deac418809c7b693d1b96fa84fcff52c0bde23",
    );
  });

  it("tells two different problems with the same rule key apart", () => {
    expect(fingerprint({ ...page, title: "The heading is vague" })).not.toBe(
      fingerprint({ ...page, title: "The footer has no hierarchy" }),
    );
  });

  it("does not take a change of case, punctuation or spacing for another problem", () => {
    const one = fingerprint({ ...page, title: "The heading is vague." });
    expect(fingerprint({ ...page, title: "  the HEADING is   vague!! " })).toBe(one);
  });

  it("leaves the identity of an element alone, whatever its title", () => {
    const element = {
      ...page,
      location: {
        kind: "element",
        selector: "h1.title",
        mark: 1,
        box: { x: 0, y: 0, width: 1, height: 1 },
      },
    } as FingerprintInput;
    expect(fingerprint({ ...element, title: "Anything" })).toBe(fingerprint(element));
  });

  it("does not let a title with no letters or digits change the identity, and cuts a very long one", () => {
    expect(fingerprint({ ...page, title: "!!! ---" })).toBe(fingerprint(page));
    expect(fingerprint({ ...page, title: "x".repeat(200) })).toBe(
      fingerprint({ ...page, title: "x".repeat(80) + "yyyy" }),
    );
  });
});
