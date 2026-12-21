import type { Page } from "playwright-core";
import { describe, expect, it, vi } from "vitest";
import { MAX_TRIGGERS, readWithMenus } from "../src/open-menus.js";

// The page as the reader sees it: it answers each evaluate in turn, and has the controls that say they open a menu.
function fakePage(handles: unknown[], answers: { links: string[] }[]) {
  let call = 0;
  const evaluate = vi.fn(async () => {
    call += 1;
    // the first call opens the <details> (a number), the others read the page
    return call === 1
      ? 0
      : { ...(answers[Math.min(call - 2, answers.length - 1)] ?? { links: [] }), html: null };
  });
  const page = {
    evaluate,
    waitForTimeout: vi.fn(async () => undefined),
    locator: () => ({ elementHandles: async () => handles }),
  };
  return { page: page as unknown as Page, evaluate };
}
const handle = (options: { visible?: boolean; fail?: Error } = {}) => ({
  isVisible: vi.fn(async () => options.visible ?? true),
  hover: vi.fn(async () => {
    if (options.fail !== undefined) throw options.fail;
  }),
  dispose: vi.fn(async () => undefined),
});
const guard = <T>(work: Promise<T>): Promise<T> => work;
const idle = new AbortController().signal;

describe("readWithMenus", () => {
  it("passes the mouse over at most the first controls, and never more", async () => {
    const handles = Array.from({ length: MAX_TRIGGERS + 5 }, () => handle());
    const { page } = fakePage(handles, [{ links: ["https://a/"] }]);
    await readWithMenus(page, { guard, signal: idle });
    const hovered = handles.filter((item) => item.hover.mock.calls.length > 0);
    expect(hovered).toHaveLength(MAX_TRIGGERS);
    expect(handles.every((item) => item.dispose.mock.calls.length <= 1)).toBe(true);
  });

  it("stops when the time of the menus is spent, and keeps what it has", async () => {
    const handles = [handle(), handle()];
    const { page } = fakePage(handles, [{ links: ["https://a/"] }]);
    const report = await readWithMenus(page, { guard, signal: idle, budgetMs: -1 });
    expect(handles.some((item) => item.hover.mock.calls.length > 0)).toBe(false);
    expect(report.links).toEqual(["https://a/"]);
  });

  it("skips a control that is hidden or that cannot be hovered, and joins the links of each menu once", async () => {
    const hidden = handle({ visible: false });
    const covered = handle({ fail: new Error("element is covered") });
    const good = handle();
    const { page } = fakePage(
      [hidden, covered, good],
      [{ links: ["https://a/", "https://b/"] }, { links: ["https://b/", "https://c/"] }],
    );
    const report = await readWithMenus(page, { guard, signal: idle });
    expect(hidden.hover).not.toHaveBeenCalled();
    expect(report.links).toEqual(["https://a/", "https://b/", "https://c/"]);
  });

  it("does not swallow the stop of the whole read", async () => {
    const stopped = new AbortController();
    const failing = handle({ fail: new Error("the context was closed") });
    failing.hover.mockImplementation(async () => {
      stopped.abort();
      throw new Error("the context was closed");
    });
    const { page } = fakePage([failing], [{ links: [] }]);
    await expect(readWithMenus(page, { guard, signal: stopped.signal })).rejects.toThrow("closed");
  });
});
