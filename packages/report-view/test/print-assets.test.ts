import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRINT_PAGE } from "../src/model/slices.js";
import { PRINT_FONTS, REPORT_CSS } from "../src/print/assets.generated.js";
import { PRINT_CSS, fontFaceCss, printCss } from "../src/print/style.js";

const read = (path: string): Buffer => readFileSync(new URL(path, import.meta.url));
const fontFile = (subset: string, weight: number): Buffer =>
  read(
    `../node_modules/@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-${subset}-${String(weight)}-normal.woff2`,
  );
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

describe("the generated assets of the printed report", () => {
  it("hold the stylesheet of the screen as it is in src/report.css", () => {
    expect(REPORT_CSS).toBe(read("../src/report.css").toString("utf8").replaceAll("\r\n", "\n"));
  });

  it("hold the two weights of the font in the two subsets that cover the languages of Europe", () => {
    expect(PRINT_FONTS.map((font) => `${font.subset} ${String(font.weight)}`)).toEqual([
      "latin 400",
      "latin 700",
      "latin-ext 400",
      "latin-ext 700",
    ]);
  });

  it("hold the font files of the package, byte for byte, and say their checksum", () => {
    for (const font of PRINT_FONTS) {
      const bytes = Buffer.from(font.base64, "base64");
      expect(bytes.equals(fontFile(font.subset, font.weight))).toBe(true);
      expect(sha256(bytes)).toBe(font.sha256);
    }
  });

  it("name the licence of the font and where it comes from", () => {
    const source = read("../src/print/assets.generated.ts").toString("utf8");
    expect(source).toContain("SIL Open Font License 1.1");
    expect(source).toContain("@fontsource/atkinson-hyperlegible 5.3.0");
    for (const font of PRINT_FONTS) expect(source).toContain(font.sha256);
  });
});

describe("fontFaceCss: the font inside the document", () => {
  const css = fontFaceCss();

  it("has one rule for each weight, with the font inside the rule and no file to fetch", () => {
    expect(css.match(/@font-face/g)).toHaveLength(4);
    expect(css).toContain("font-weight:400");
    expect(css).toContain("font-weight:700");
    expect(css.match(/unicode-range:U+/g)).toHaveLength(4);
    expect(
      css.match(/url\([^)]*\)/g)?.every((url) => url.startsWith("url(data:font/woff2;base64,")),
    ).toBe(true);
    expect(css).not.toContain("http");
  });

  it("makes a print wait for the font instead of drawing the page with another one first", () => {
    expect(css.match(/font-display:block/g)).toHaveLength(4);
  });
});

describe("PRINT_CSS: the sheet", () => {
  it("is A4, with the margins that the exporter gives to the PDF", () => {
    const { top, right, bottom, left } = PRINT_PAGE.marginMm;
    expect(PRINT_CSS).toContain(
      `@page { size: A4; margin: ${top}mm ${right}mm ${bottom}mm ${left}mm }`,
    );
  });

  it("keeps the colours of the circles and the cards in a print", () => {
    expect(PRINT_CSS).toContain("print-color-adjust: exact");
    expect(PRINT_CSS).toContain("-webkit-print-color-adjust: exact");
  });

  it("keeps a card and a slice whole, and starts each page and the method on a new sheet", () => {
    expect(PRINT_CSS).toMatch(/\.fdp \.fd-card \{[^}]*break-inside: avoid/);
    expect(PRINT_CSS).toMatch(/\.fdp-slice \{[^}]*break-inside: avoid/);
    expect(PRINT_CSS).toMatch(/\.fdp-section, \.fdp-appendix \{ break-before: page \}/);
  });

  it("does not leave a card out of a print, as the screen does for a card that is off the screen", () => {
    expect(REPORT_CSS).toContain("content-visibility: auto");
    expect(PRINT_CSS).toMatch(/\.fdp \.fd-card \{[^}]*content-visibility: visible/);
  });

  it("is a light sheet", () => {
    expect(PRINT_CSS).toMatch(/body\.fdp \{[^}]*background: #fff/);
  });
});

describe("printCss: the whole stylesheet", () => {
  it("is the fonts, then the stylesheet of the screen, then the sheet, and has no web address", () => {
    const css = printCss(true);
    expect(css.indexOf("@font-face")).toBeLessThan(css.indexOf(".fd-card"));
    expect(css.indexOf(".fd-card")).toBeLessThan(css.indexOf("@page"));
    expect(css).not.toContain("@import");
    expect(css).not.toContain("http");
  });

  it("can leave the fonts out", () => {
    expect(printCss(false)).not.toContain("@font-face");
    expect(printCss(false).startsWith(REPORT_CSS)).toBe(true);
  });
});
