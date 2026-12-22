import { describe, expect, it } from "vitest";
import { FlawDotError, type PageTarget } from "@flawdot/core-model";
import { createDiscoveryMemory } from "../src/discoveries.js";
import type { DiscoveryStore } from "../src/ports.js";
import { SITE, makeDiscovery } from "./support/discovery-result.js";

// The memory of discovery has a store behind it: what a discovery said is written there, and a server that starts later
// reads it back the first time a page is asked for.

function fakeStore(options: { failSave?: boolean; failLoad?: boolean } = {}) {
  const files = new Map<string, readonly PageTarget[]>();
  const journal = { saves: 0, loads: 0 };
  const store: DiscoveryStore = {
    save: (origin, pages) => {
      journal.saves += 1;
      if (options.failSave === true) return Promise.reject(new Error("disk full: /secret/path"));
      files.set(origin, pages);
      return Promise.resolve();
    },
    load: (origin) => {
      journal.loads += 1;
      if (options.failLoad === true) return Promise.reject(new Error("unreadable: /secret/path"));
      return Promise.resolve(files.get(origin));
    },
  };
  return { store, files, journal };
}

const refusal = async (run: () => Promise<unknown>): Promise<FlawDotError> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof FlawDotError) return error;
    throw error;
  }
  throw new Error("expected a FlawDotError");
};

describe("persist: what a discovery says is written to the store", () => {
  it("writes the pages of the site, each with its template, under the origin", async () => {
    const { store, files } = fakeStore();
    const memory = createDiscoveryMemory({ store });
    const result = makeDiscovery();
    memory.remember(result);
    await memory.persist(result);

    const saved = files.get(SITE);
    expect(saved).toBeDefined();
    expect(saved).toContainEqual({
      url: `${SITE}/products/boots`,
      templateKey: "/products/:slug",
      templateSize: 12,
    });
    expect(saved).toContainEqual({ url: `${SITE}/about`, templateKey: "/about", templateSize: 1 });
  });

  it("replaces what the store had of the site at the last discovery", async () => {
    const { store, files } = fakeStore();
    const memory = createDiscoveryMemory({ store });
    await memory.persist(makeDiscovery());
    await memory.persist(makeDiscovery({ groups: [], options: [] }));
    expect(files.get(SITE)).toEqual([]);
  });

  it("does not fail when the store cannot write, and says it in the log without the detail of the error", async () => {
    const { store } = fakeStore({ failSave: true });
    const lines: string[] = [];
    const memory = createDiscoveryMemory({ store, log: (line) => lines.push(line) });
    await expect(memory.persist(makeDiscovery())).resolves.toBeUndefined();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/discover/i);
  });

  it("does nothing, and does not fail, with no store", async () => {
    await expect(createDiscoveryMemory().persist(makeDiscovery())).resolves.toBeUndefined();
  });
});

describe("resolve: the pages of a site, also after the server was started again", () => {
  it("gives from the memory what it knows, and does not ask the store", async () => {
    const { store, journal } = fakeStore();
    const memory = createDiscoveryMemory({ store });
    memory.remember(makeDiscovery());
    const pages = await memory.resolve(SITE, [`${SITE}/about`]);
    expect(pages).toEqual([{ url: `${SITE}/about`, templateKey: "/about", templateSize: 1 }]);
    expect(journal.loads).toBe(0);
  });

  it("reads the site from the store when a server that did not search is asked, with the same templates", async () => {
    const { store } = fakeStore();
    const before = createDiscoveryMemory({ store });
    const result = makeDiscovery();
    before.remember(result);
    await before.persist(result);
    const expected = before.target(`${SITE}/products/boots`);

    const after = createDiscoveryMemory({ store });
    const [page] = await after.resolve(SITE, [`${SITE}/products/boots`]);
    expect(page).toEqual(expected);
  });

  it("asks the store once for a site, and then knows its pages", async () => {
    const { store, journal } = fakeStore();
    const before = createDiscoveryMemory({ store });
    await before.persist(makeDiscovery());

    const after = createDiscoveryMemory({ store });
    await after.resolve(SITE, [`${SITE}/about`]);
    await after.resolve(SITE, [`${SITE}/products/shoes`, `${SITE}/about`]);
    expect(journal.loads).toBe(1);
  });

  it("refuses a page that discovery did not find, with a message that does not say the address", async () => {
    const { store } = fakeStore();
    const before = createDiscoveryMemory({ store });
    await before.persist(makeDiscovery());
    const after = createDiscoveryMemory({ store });
    const error = await refusal(() => after.resolve(SITE, [`${SITE}/never?token=SECRET-WORD`]));
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).toContain("flawdot_discover");
    expect(error.message).not.toContain("SECRET-WORD");
  });

  it("refuses with the same message when the store has nothing, or cannot read, and does not say why", async () => {
    for (const store of [fakeStore().store, fakeStore({ failLoad: true }).store]) {
      const memory = createDiscoveryMemory({ store });
      const error = await refusal(() => memory.resolve(SITE, [`${SITE}/about`]));
      expect(error.code).toBe("INVALID_INPUT");
      expect(error.message).toContain("flawdot_discover");
      expect(error.message).not.toContain("secret");
    }
  });

  it("refuses with no store, as the memory alone did", async () => {
    const error = await refusal(() => createDiscoveryMemory().resolve(SITE, [`${SITE}/about`]));
    expect(error.code).toBe("INVALID_INPUT");
  });

  it("does not take from the store a page that is not of the site that was asked for", async () => {
    const { store, files } = fakeStore();
    files.set(SITE, [
      { url: "http://evil.example/about", templateKey: "/about", templateSize: 1 },
      { url: `${SITE}/about`, templateKey: "/about", templateSize: 1 },
    ]);
    const memory = createDiscoveryMemory({ store });
    const error = await refusal(() => memory.resolve(SITE, ["http://evil.example/about"]));
    expect(error.code).toBe("INVALID_INPUT");
    const [page] = await memory.resolve(SITE, [`${SITE}/about`]);
    expect(page?.url).toBe(`${SITE}/about`);
  });

  it("gives the pages in the order they were asked, and refuses the whole list if one is missing", async () => {
    const { store } = fakeStore();
    const before = createDiscoveryMemory({ store });
    await before.persist(makeDiscovery());
    const after = createDiscoveryMemory({ store });
    const pages = await after.resolve(SITE, [`${SITE}/about`, `${SITE}/`]);
    expect(pages.map((page) => page.url)).toEqual([`${SITE}/about`, `${SITE}/`]);
    await expect(after.resolve(SITE, [`${SITE}/about`, `${SITE}/nope`])).rejects.toBeInstanceOf(
      FlawDotError,
    );
  });
});

describe("resolve: what the store is asked, and when", () => {
  it("is asked once for a site that it has nothing of, however many times a page of it is asked", async () => {
    const { store, journal } = fakeStore();
    const memory = createDiscoveryMemory({ store });
    for (let call = 0; call < 3; call += 1) {
      await refusal(() => memory.resolve(SITE, [`${SITE}/about`]));
    }
    expect(journal.loads).toBe(1);
  });

  it("does not put over a discovery that came while the store was being read", async () => {
    let release: (pages: readonly PageTarget[]) => void = () => undefined;
    const store: DiscoveryStore = {
      save: () => Promise.resolve(),
      load: () =>
        new Promise<readonly PageTarget[]>((resolve) => {
          release = resolve;
        }),
    };
    const memory = createDiscoveryMemory({ store });
    const waiting = memory.resolve(SITE, [`${SITE}/about`]);
    // The search of the site ends while the old record is still being read.
    memory.remember(makeDiscovery());
    release([{ url: `${SITE}/about`, templateKey: "/old", templateSize: 99 }]);
    const [page] = await waiting;
    expect(page).toEqual({ url: `${SITE}/about`, templateKey: "/about", templateSize: 1 });
  });
});

describe("resolve: two calls at once for the same site", () => {
  it("both get the pages, and the store is read once", async () => {
    const files = new Map<string, readonly PageTarget[]>();
    let loads = 0;
    const store: DiscoveryStore = {
      save: (origin, pages) => (files.set(origin, pages), Promise.resolve()),
      load: async (origin) => {
        loads += 1;
        await new Promise((resolve) => setTimeout(resolve, 30));
        return files.get(origin);
      },
    };
    const before = createDiscoveryMemory({ store });
    await before.persist(makeDiscovery());

    const after = createDiscoveryMemory({ store });
    const [one, two] = await Promise.all([
      after.resolve(SITE, [`${SITE}/about`]),
      after.resolve(SITE, [`${SITE}/products/shoes`]),
    ]);
    expect(one?.[0]?.url).toBe(`${SITE}/about`);
    expect(two?.[0]?.url).toBe(`${SITE}/products/shoes`);
    expect(loads).toBe(1);
  });

  it("can be used apart from the memory that has it", async () => {
    const memory = createDiscoveryMemory();
    memory.remember(makeDiscovery());
    const { resolve } = memory;
    expect(await resolve(SITE, [`${SITE}/about`])).toHaveLength(1);
  });
});
