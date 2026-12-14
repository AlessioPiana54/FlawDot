import type { DiscoveryResult } from "@flawdot/core-model";

export const SITE = "http://shop.example";

/**
 * What discovery could say of a small shop: a home page, a template of 12 product pages (3 of them known by address) and
 * a page of its own. The recommended option has the pages that stand for each template, "all" has every page found.
 */
export function makeDiscovery(overrides: Partial<DiscoveryResult> = {}): DiscoveryResult {
  const home = { url: `${SITE}/`, templateKey: "/", templateSize: 1 };
  const shoes = { url: `${SITE}/products/shoes`, templateKey: "/products/:slug", templateSize: 12 };
  const about = { url: `${SITE}/about`, templateKey: "/about", templateSize: 1 };
  return {
    origin: SITE,
    totalFound: 14,
    groups: [
      { templateKey: "/", size: 1, representative: home.url, samples: [] },
      {
        templateKey: "/products/:slug",
        size: 12,
        representative: shoes.url,
        samples: [`${SITE}/products/boots`, `${SITE}/products/socks`],
      },
      { templateKey: "/about", size: 1, representative: about.url, samples: [] },
    ],
    options: [
      {
        id: "recommended",
        isRecommended: true,
        pages: [home, shoes, about],
        captures: 6,
        minutes: 1.4,
        costUsd: 0.5,
      },
      {
        id: "all",
        isRecommended: false,
        pages: [home, shoes, about],
        captures: 28,
        minutes: 6.2,
        costUsd: 2.4,
      },
      {
        id: "single",
        isRecommended: false,
        pages: [home],
        captures: 2,
        minutes: 0.5,
        costUsd: 0.2,
      },
    ],
    ...overrides,
  };
}
