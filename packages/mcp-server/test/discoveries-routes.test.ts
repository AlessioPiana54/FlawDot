import { describe, expect, it } from "vitest";
import { createDiscoveryMemory } from "../src/discoveries.js";
import { SITE, makeDiscovery } from "./support/discovery-result.js";

// The pages of a router with a hash (`#/about`) are pages of their own: the memory of a discovery keeps them apart.

describe("what the server remembers of a site with a router with a hash", () => {
  it("gives each route with its own template, and the page itself apart from them", () => {
    const memory = createDiscoveryMemory();
    memory.remember(
      makeDiscovery({
        groups: [
          { templateKey: "/", size: 1, representative: `${SITE}/`, samples: [] },
          { templateKey: "/#/about", size: 1, representative: `${SITE}/#/about`, samples: [] },
          {
            templateKey: "/#/blog/:slug",
            size: 2,
            representative: `${SITE}/#/blog/a`,
            samples: [`${SITE}/#/blog/a`, `${SITE}/#/blog/b`],
          },
        ],
      }),
    );

    expect(memory.target(`${SITE}/#/about/`)).toMatchObject({ templateKey: "/#/about" });
    expect(memory.target(`${SITE}/#/blog/b`)).toMatchObject({
      url: `${SITE}/#/blog/b`,
      templateKey: "/#/blog/:slug",
      templateSize: 2,
    });
    expect(memory.target(`${SITE}/#top`)).toMatchObject({ templateKey: "/" });
    expect(() => memory.target(`${SITE}/#/never-found`)).toThrow(/flawdot_discover/);
  });
});
