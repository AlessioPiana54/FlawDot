import { describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { createDiscoveryMemory } from "../src/discoveries.js";
import { SITE, makeDiscovery } from "./support/discovery-result.js";

const refusal = (run: () => unknown): FlawDotError => {
  try {
    run();
  } catch (error) {
    if (error instanceof FlawDotError) return error;
    throw error;
  }
  throw new Error("expected a FlawDotError");
};

describe("what the server remembers of a discovery", () => {
  it("gives a page found by discovery with the template it was found with", () => {
    const memory = createDiscoveryMemory();
    memory.remember(makeDiscovery());

    expect(memory.target(`${SITE}/products/shoes`)).toEqual({
      url: `${SITE}/products/shoes`,
      templateKey: "/products/:slug",
      templateSize: 12,
    });
  });

  it("knows a page that only a group lists as a sample, with the template and the size of its group", () => {
    const memory = createDiscoveryMemory();
    memory.remember(makeDiscovery());

    expect(memory.target(`${SITE}/products/boots`)).toEqual({
      url: `${SITE}/products/boots`,
      templateKey: "/products/:slug",
      templateSize: 12,
    });
  });

  it("finds a page whatever the spelling of its address", () => {
    const memory = createDiscoveryMemory();
    memory.remember(makeDiscovery());

    expect(memory.target("HTTP://Shop.example/about#team").templateKey).toBe("/about");
  });

  it("refuses a page that discovery did not find, and says to run it first", () => {
    const memory = createDiscoveryMemory();
    memory.remember(makeDiscovery());

    const error = refusal(() => memory.target(`${SITE}/secret`));

    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).toContain("flawdot_discover");
  });

  it("refuses every page before anything was discovered", () => {
    const error = refusal(() => createDiscoveryMemory().target(`${SITE}/`));
    expect(error.code).toBe("INVALID_INPUT");
  });

  it("does not repeat in the message what was typed", () => {
    const error = refusal(() => createDiscoveryMemory().target(`${SITE}/?token=SECRET-WORD`));
    expect(error.message).not.toContain("SECRET-WORD");
  });

  it("forgets the pages of a site when the same site is discovered again", () => {
    const memory = createDiscoveryMemory();
    memory.remember(makeDiscovery());
    memory.remember(
      makeDiscovery({
        groups: [],
        options: [
          {
            id: "single",
            isRecommended: true,
            pages: [{ url: `${SITE}/`, templateKey: "/", templateSize: 1 }],
            captures: 2,
            minutes: 0.5,
            costUsd: null,
          },
        ],
      }),
    );

    expect(memory.target(`${SITE}/`).templateKey).toBe("/");
    expect(refusal(() => memory.target(`${SITE}/about`)).code).toBe("INVALID_INPUT");
  });

  it("keeps the last five sites and lets the oldest go", () => {
    const memory = createDiscoveryMemory();
    for (let site = 1; site <= 6; site += 1) {
      const origin = `http://site${String(site)}.example`;
      memory.remember(
        makeDiscovery({
          origin,
          groups: [],
          options: [
            {
              id: "single",
              isRecommended: true,
              pages: [{ url: `${origin}/`, templateKey: "/", templateSize: 1 }],
              captures: 2,
              minutes: 0.5,
              costUsd: null,
            },
          ],
        }),
      );
    }

    expect(refusal(() => memory.target("http://site1.example/")).code).toBe("INVALID_INPUT");
    expect(memory.target("http://site2.example/").templateKey).toBe("/");
    expect(memory.target("http://site6.example/").templateKey).toBe("/");
  });
});
