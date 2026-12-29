import { readFileSync } from "node:fs";
import { DEFAULT_THEME } from "@flawdot/annotation/browser";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/report.css", import.meta.url), "utf8");

const token = (name: string): string => {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (match?.[1] === undefined) throw new Error(`The token --${name} is not in report.css`);
  return match[1].trim();
};

const channel = (value: number): number => {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((at) => channel(Number.parseInt(hex.slice(at, at + 2), 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string): number => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
};

describe("the tokens of report.css", () => {
  it("are the colours of the circles of the PNG", () => {
    expect(token("fd-sev-critical")).toBe(DEFAULT_THEME.colors.critical);
    expect(token("fd-sev-medium")).toBe(DEFAULT_THEME.colors.medium);
    expect(token("fd-sev-low")).toBe(DEFAULT_THEME.colors.low);
    expect(token("fd-ink")).toBe(DEFAULT_THEME.ink);
    expect(token("fd-on-severity")).toBe(DEFAULT_THEME.numeralColor);
  });

  it("are the sizes of the circles of the PNG", () => {
    expect(token("fd-disc-critical")).toBe(`${DEFAULT_THEME.diameters.critical}px`);
    expect(token("fd-disc-medium")).toBe(`${DEFAULT_THEME.diameters.medium}px`);
    expect(token("fd-disc-low")).toBe(`${DEFAULT_THEME.diameters.low}px`);
  });

  it.each([
    ["fd-ink", "fd-plate"],
    ["fd-ink", "fd-ground"],
    ["fd-ink", "fd-selected"],
    ["fd-ink", "fd-plate-tint"],
    ["fd-ink-muted", "fd-plate"],
    ["fd-ink-muted", "fd-plate-tint"],
    ["fd-ink-muted", "fd-selected"],
    ["fd-fixed", "fd-plate"],
    ["fd-on-severity", "fd-sev-critical"],
    ["fd-on-severity", "fd-sev-medium"],
    ["fd-on-severity", "fd-sev-low"],
  ])("give a contrast of 4.5 to 1 or more for %s on %s", (foreground, background) => {
    expect(contrast(token(foreground), token(background))).toBeGreaterThanOrEqual(4.5);
  });

  it("measure the contrast the way WCAG does", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeLessThan(4.5);
  });
});

describe("the style of the plate", () => {
  it("keeps the targets of the circles at 24 px or more by sizing them in the component, and shows the focus", () => {
    expect(css).toContain(".fd-plate button:focus-visible");
    expect(css).toMatch(/\.fd-plate__mark\s*{[^}]*aspect-ratio: 1/);
  });
});
