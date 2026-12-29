// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FindingCard } from "../src/FindingCard.js";
import { labelsFor } from "../src/labels/index.js";
import { expectNoViolations } from "./support/axe.js";
import { finding, item } from "./support/fixtures.js";

afterEach(cleanup);

const en = labelsFor("en");

describe("FindingCard", () => {
  it("shows the number, the title, the severity, the category and where it comes from", () => {
    const { container } = render(
      <FindingCard item={item(finding(4, "critical", { title: "Low contrast" }))} labels={en} />,
    );
    expect(screen.getByRole("heading", { name: "Low contrast" })).toBeTruthy();
    expect(container.querySelector(".fd-card__number")?.textContent).toBe("4");
    expect(container.querySelector(".fd-card__meta")?.textContent).toBe(
      "CriticalAccessibilityVerified",
    );
  });

  it("shows why it matters, how to fix it and the principle", () => {
    render(
      <FindingCard
        item={item(finding(1, "low", { explanation: "People cannot read it", fix: "Use #000" }))}
        labels={en}
      />,
    );
    expect(screen.getByText("Why it matters").nextElementSibling?.textContent).toBe(
      "People cannot read it",
    );
    expect(screen.getByText("How to fix").nextElementSibling?.textContent).toBe("Use #000");
    expect(screen.getByText("Principle").nextElementSibling?.textContent).toBe(
      "WCAG 1.4.3 · Contrast (Minimum)",
    );
  });

  it("shows an AI suggestion with its confidence", () => {
    const { container } = render(
      <FindingCard item={item(finding(1, "medium", { ai: 0.724 }))} labels={en} />,
    );
    expect(container.querySelector(".fd-card__source")?.textContent).toBe(
      "AI suggestion · 72% confidence",
    );
    expect(container.querySelector(".fd-card__source")?.getAttribute("data-source")).toBe("ai");
  });

  it("shows the evidence between quotes, and the element with its selector and its count", () => {
    const { container } = render(
      <FindingCard
        item={item(finding(1, "low", { evidence: "#ccc on #fff, 1.6:1", count: 3 }), {
          name: "Buy now",
          occurrences: 2,
        })}
        labels={en}
      />,
    );
    expect(container.querySelector("q")?.textContent).toBe("#ccc on #fff, 1.6:1");
    const element = screen.getByText("Element").nextElementSibling;
    expect(element?.textContent).toBe("Buy now #e1 3 elements 2 similar elements");
    expect(element?.querySelector("code")?.textContent).toBe("#e1");
  });

  it("keeps the name of the element inside its quotes and the space outside them", () => {
    render(<FindingCard item={item(finding(1, "low"), { name: "Buy now" })} labels={en} />);
    const element = screen.getByText("Element").nextElementSibling;
    expect(element?.querySelector("q")?.textContent).toBe("Buy now");
    expect(element?.querySelector("q")?.nextSibling?.textContent).toBe(" ");
  });

  it("does not count a single element, and rounds the confidence to the nearest percent", () => {
    const { container } = render(
      <FindingCard item={item(finding(1, "low", { count: 1, ai: 0.726 }))} labels={en} />,
    );
    expect(screen.getByText("Element").nextElementSibling?.textContent).toBe("#e1");
    expect(container.querySelector(".fd-card__source")?.textContent).toBe(
      "AI suggestion · 73% confidence",
    );
  });

  it("has no element for a problem of the whole page, and says so in the badge", () => {
    const { container } = render(
      <FindingCard item={item(finding(null, "low", { page: true }))} labels={en} />,
    );
    expect(container.querySelector(".fd-card__number")?.textContent).toBe("Whole page");
    expect(screen.queryByText("Element")).toBeNull();
  });

  it.each([
    ["new", "New"],
    ["still_open", "Still open"],
  ] as const)("marks a %s problem", (comparison, text) => {
    const { container } = render(
      <FindingCard item={item(finding(1, "low"), { comparison })} labels={en} />,
    );
    expect(container.querySelector(".fd-card__badge")?.textContent).toBe(text);
  });

  it("marks an ignored problem and a fixed one, and has no badge otherwise", () => {
    const ignored = render(
      <FindingCard item={item(finding(null, "low"), { ignored: true })} labels={en} />,
    );
    expect(ignored.container.querySelector(".fd-card__badge")?.textContent).toBe("Ignored");
    expect(ignored.container.querySelector("article")?.getAttribute("data-variant")).toBe(
      "ignored",
    );
    cleanup();
    const fixed = render(
      <FindingCard item={item(finding(2, "low"))} labels={en} variant="fixed" />,
    );
    expect(fixed.container.querySelector(".fd-card__badge")?.textContent).toBe("Fixed");
    expect(fixed.container.querySelector("article")?.getAttribute("data-variant")).toBe("fixed");
    cleanup();
    const plain = render(<FindingCard item={item(finding(2, "low"))} labels={en} />);
    expect(plain.container.querySelector(".fd-card__badge")).toBeNull();
  });

  it("tells the selected card", () => {
    const { container } = render(
      <FindingCard item={item(finding(1, "low"))} labels={en} selected />,
    );
    expect(container.querySelector("article")?.getAttribute("aria-current")).toBe("true");
  });

  it("has a button for each action that it is given, and none for the ones it is not", () => {
    const first = render(<FindingCard item={item(finding(1, "low"))} labels={en} />);
    expect(first.container.querySelector("button")).toBeNull();
    cleanup();
    const onSelect = vi.fn();
    const onIgnore = vi.fn();
    const onCopyPrompt = vi.fn();
    const found = finding(1, "low", { title: "Click me" });
    render(
      <FindingCard
        item={item(found)}
        labels={en}
        onSelect={onSelect}
        onIgnore={onIgnore}
        onCopyPrompt={onCopyPrompt}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Click me" }));
    fireEvent.click(screen.getByRole("button", { name: "Ignore" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy fix as prompt" }));
    expect(onSelect).toHaveBeenCalledWith(found.id);
    expect(onIgnore).toHaveBeenCalledWith(found.id);
    expect(onCopyPrompt).toHaveBeenCalledWith(found.id);
  });

  it("offers Restore for an ignored problem", () => {
    render(
      <FindingCard
        item={item(finding(null, "low"), { ignored: true })}
        labels={en}
        onIgnore={() => undefined}
      />,
    );
    expect(screen.getByRole("button", { name: "Restore" })).toBeTruthy();
  });

  it("shows the texts of the page and of the AI as text, never as markup", () => {
    const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const { container } = render(
      <FindingCard
        item={item(
          finding(1, "low", {
            title: hostile,
            explanation: hostile,
            fix: hostile,
            evidence: hostile,
            selector: hostile,
          }),
          { name: hostile },
        )}
        labels={en}
      />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain(hostile);
  });

  it("shows long, non-Latin and right-to-left texts as they are, each with its own direction", () => {
    const long = "x".repeat(150);
    const { container } = render(
      <FindingCard
        item={item(
          finding(1, "low", {
            title: `${long} 日本語のタイトル مرحبا 🙂`,
            explanation: "هذا نص عربي",
          }),
        )}
        labels={en}
      />,
    );
    expect(container.textContent).toContain(long);
    expect(container.textContent).toContain("日本語のタイトル");
    expect(container.textContent).toContain("هذا نص عربي");
    expect(container.querySelector("h3")?.getAttribute("dir")).toBe("auto");
    expect(container.querySelectorAll("dd[dir='auto']").length).toBeGreaterThan(2);
  });

  it("speaks the language of the report", () => {
    const { container } = render(
      <FindingCard
        item={item(finding(1, "critical"), { comparison: "new" })}
        labels={labelsFor("it")}
      />,
    );
    expect(screen.getByText("Perché conta")).toBeTruthy();
    expect(container.querySelector(".fd-card__meta")?.textContent).toBe(
      "CriticaAccessibilitàVerificatoNuovo",
    );
  });

  it.each(["critical", "medium", "low"] as const)(
    "has no axe violations (%s, with actions)",
    async (severity) => {
      const { container } = render(
        <FindingCard
          item={item(finding(1, severity, { evidence: "e", ai: 0.5 }), {
            name: "n",
            comparison: "new",
          })}
          labels={en}
          selected
          onSelect={() => undefined}
          onIgnore={() => undefined}
          onCopyPrompt={() => undefined}
        />,
      );
      await expectNoViolations(container);
    },
  );
});
