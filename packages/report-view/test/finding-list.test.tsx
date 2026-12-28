// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FindingList } from "../src/FindingList.js";
import { labelsFor } from "../src/labels/index.js";
import { expectNoViolations } from "./support/axe.js";
import { finding, item, page } from "./support/fixtures.js";

afterEach(cleanup);

const en = labelsFor("en");

const rule1 = finding(1, "critical", { title: "Rule one" });
const rule2 = finding(2, "medium", { title: "Rule two" });
const wholePage = finding(null, "low", { seed: 50, page: true, title: "Whole page one" });
const ai1 = finding(3, "low", { seed: 31, ai: 0.9, category: "ux", title: "Suggestion shown" });
const ai2 = finding(4, "low", { seed: 32, ai: 0.8, category: "ux", title: "Suggestion folded A" });
const ai3 = finding(5, "low", { seed: 33, ai: 0.7, category: "ux", title: "Suggestion folded B" });
const ignored = finding(null, "low", { seed: 60, title: "Ignored one" });
const fixed = finding(1, "low", { seed: 70, title: "Fixed one" });

const reportPage = page(
  [
    item(rule1),
    item(rule2),
    item(ai1),
    item(ai2),
    item(ai3),
    item(wholePage),
    item(ignored, { ignored: true }),
  ],
  {
    suggestions: [{ category: "ux", shown: [ai1.id], more: [ai2.id, ai3.id] }],
    fixed: [fixed],
  },
);

const titles = (): string[] =>
  screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent ?? "");

describe("FindingList", () => {
  it("lists the problems in the order of the page: the circles first, the whole page last", () => {
    render(<FindingList page={reportPage} labels={en} selectedId={null} />);
    expect(titles().slice(0, 4)).toEqual([
      "Rule one",
      "Rule two",
      "Suggestion shown",
      "Whole page one",
    ]);
  });

  it("folds the suggestions behind a button that says how many and of which category", () => {
    render(<FindingList page={reportPage} labels={en} selectedId={null} />);
    expect(titles()).not.toContain("Suggestion folded A");
    expect(screen.getByRole("button", { name: "Show 2 more (UX)" })).toBeTruthy();
  });

  it("opens the folded suggestions of the category when the button is pressed", () => {
    render(<FindingList page={reportPage} labels={en} selectedId={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more (UX)" }));
    expect(titles()).toContain("Suggestion folded A");
    expect(titles()).toContain("Suggestion folded B");
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
  });

  it("shows everything when it is asked to expand all", () => {
    render(<FindingList page={reportPage} labels={en} selectedId={null} expandAll />);
    expect(titles()).toContain("Suggestion folded B");
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
  });

  it("opens a folded card when its circle is selected, and folds only the others", () => {
    render(<FindingList page={reportPage} labels={en} selectedId={ai2.id} />);
    expect(titles()).toContain("Suggestion folded A");
    expect(titles()).not.toContain("Suggestion folded B");
    expect(screen.getByRole("button", { name: "Show 1 more (UX)" })).toBeTruthy();
  });

  it("puts the ignored problems apart, closed, with their number", () => {
    const { container } = render(<FindingList page={reportPage} labels={en} selectedId={null} />);
    const details = container.querySelector<HTMLDetailsElement>(".fd-list__ignored")!;
    expect(details.open).toBe(false);
    expect(within(details).getByText("Ignored (1)")).toBeTruthy();
    expect(details.textContent).toContain("Ignored one");
    expect(container.querySelector(".fd-list__open")?.textContent).not.toContain("Ignored one");
  });

  it("puts the problems fixed since the last run apart, open, with no circle buttons", () => {
    const { container } = render(
      <FindingList
        page={reportPage}
        labels={en}
        selectedId={null}
        onSelect={() => undefined}
        onIgnore={() => undefined}
      />,
    );
    const details = container.querySelector<HTMLDetailsElement>(".fd-list__fixed")!;
    expect(details.open).toBe(true);
    expect(details.textContent).toContain("Fixed since the last run");
    expect(details.textContent).toContain("Fixed one");
    expect(details.querySelector("button")).toBeNull();
    expect(details.querySelector("article")?.getAttribute("data-variant")).toBe("fixed");
  });

  it("has no sections for what is not there", () => {
    const plain = page([item(rule1)]);
    const { container } = render(<FindingList page={plain} labels={en} selectedId={null} />);
    expect(container.querySelector("details")).toBeNull();
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
    cleanup();
    const empty = render(
      <FindingList page={page([], { fixed: [] })} labels={en} selectedId={null} />,
    );
    expect(empty.container.querySelector("details")).toBeNull();
    expect(empty.container.querySelectorAll("article")).toHaveLength(0);
  });

  it("tells the selected card", () => {
    const { container } = render(
      <FindingList page={reportPage} labels={en} selectedId={rule2.id} />,
    );
    const current = container.querySelectorAll("article[aria-current='true']");
    expect(current).toHaveLength(1);
    expect(current[0]?.id).toBe(`finding-${rule2.id}`);
  });

  it("selects on click and passes the actions to the cards", () => {
    const onSelect = vi.fn();
    const onIgnore = vi.fn();
    const onCopyPrompt = vi.fn();
    render(
      <FindingList
        page={reportPage}
        labels={en}
        selectedId={null}
        onSelect={onSelect}
        onIgnore={onIgnore}
        onCopyPrompt={onCopyPrompt}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Rule two" }));
    expect(onSelect).toHaveBeenCalledWith(rule2.id);
    fireEvent.click(screen.getAllByRole("button", { name: "Ignore" })[0]!);
    expect(onIgnore).toHaveBeenCalledWith(rule1.id);
    fireEvent.click(screen.getAllByRole("button", { name: "Copy fix as prompt" })[0]!);
    expect(onCopyPrompt).toHaveBeenCalledWith(rule1.id);
  });

  it("moves between the titles with the arrow keys and selects the one it lands on", () => {
    const onSelect = vi.fn();
    render(<FindingList page={reportPage} labels={en} selectedId={null} onSelect={onSelect} />);
    const one = screen.getByRole("button", { name: "Rule one" });
    const two = screen.getByRole("button", { name: "Rule two" });
    one.focus();
    fireEvent.keyDown(one, { key: "ArrowDown" });
    expect(document.activeElement).toBe(two);
    expect(onSelect).toHaveBeenLastCalledWith(rule2.id);
    fireEvent.keyDown(two, { key: "ArrowUp" });
    expect(document.activeElement).toBe(one);
    fireEvent.keyDown(one, { key: "ArrowUp" });
    expect(document.activeElement).toBe(one);
    fireEvent.keyDown(one, { key: "ArrowRight" });
    expect(document.activeElement).toBe(one);
  });

  it("does not go on to a card in a section that is closed, and does not select it", () => {
    const onSelect = vi.fn();
    const withIgnored = page([item(rule1), item(ignored, { ignored: true })]);
    render(<FindingList page={withIgnored} labels={en} selectedId={null} onSelect={onSelect} />);
    const last = screen.getByRole("button", { name: "Rule one" });
    last.focus();
    fireEvent.keyDown(last, { key: "ArrowDown" });
    expect(document.activeElement).toBe(last);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("goes on to a card in a section that is open", () => {
    const onSelect = vi.fn();
    const withIgnored = page([item(rule1), item(ignored, { ignored: true })]);
    const { container } = render(
      <FindingList page={withIgnored} labels={en} selectedId={null} onSelect={onSelect} />,
    );
    container.querySelector<HTMLDetailsElement>(".fd-list__ignored")!.open = true;
    const first = screen.getByRole("button", { name: "Rule one" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ignored one" }));
    expect(onSelect).toHaveBeenCalledWith(ignored.id);
  });

  it("leaves the arrows alone on a button that is not a title", () => {
    const onSelect = vi.fn();
    render(
      <FindingList
        page={reportPage}
        labels={en}
        selectedId={null}
        onSelect={onSelect}
        onIgnore={() => undefined}
      />,
    );
    const ignore = screen.getAllByRole("button", { name: "Ignore" })[0]!;
    ignore.focus();
    fireEvent.keyDown(ignore, { key: "ArrowDown" });
    expect(document.activeElement).toBe(ignore);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("has no title buttons when it has no handler", () => {
    render(<FindingList page={reportPage} labels={en} selectedId={null} onSelect={undefined} />);
    expect(screen.queryByRole("button", { name: "Rule one" })).toBeNull();
  });

  it("speaks the language of the report", () => {
    render(<FindingList page={reportPage} labels={labelsFor("it")} selectedId={null} />);
    expect(screen.getByRole("button", { name: "Show 2 more (UX)" })).toBeTruthy();
    expect(screen.getAllByText("Perché conta").length).toBeGreaterThan(0);
  });

  it("has no axe violations, with every section open", async () => {
    const { container } = render(
      <FindingList
        page={reportPage}
        labels={en}
        selectedId={rule1.id}
        onSelect={() => undefined}
        onIgnore={() => undefined}
        onCopyPrompt={() => undefined}
      />,
    );
    container.querySelectorAll("details").forEach((d) => (d.open = true));
    await expectNoViolations(container);
  });
});

describe("FindingList with many problems", () => {
  const many = Array.from({ length: 200 }, (_, index) =>
    item(
      finding(index + 1, (["critical", "medium", "low"] as const)[index % 3]!, { seed: index + 1 }),
    ),
  );

  it("shows 200 problems, with three-digit numbers, each with its own id", () => {
    const { container } = render(
      <FindingList page={page(many)} labels={en} selectedId={null} onSelect={() => undefined} />,
    );
    const articles = [...container.querySelectorAll("article")];
    expect(articles).toHaveLength(200);
    expect(new Set(articles.map((a) => a.id)).size).toBe(200);
    expect(container.querySelectorAll(".fd-card__number")[199]?.textContent).toBe("200");
  });
});
