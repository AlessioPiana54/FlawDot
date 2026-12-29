import { CONTENT_WIDTH_PX, PRINT_PAGE } from "../model/slices.js";
import { PRINT_FONTS, REPORT_CSS } from "./assets.generated.js";

const { top, right, bottom, left } = PRINT_PAGE.marginMm;

/**
 * The embedded Atkinson Hyperlegible (the latin and the latin-ext subsets, each for its own characters), so that the PDF looks the same on every system and works offline. `font-display:
 * block` makes a print wait for the font instead of drawing the page with another one first.
 */
export function fontFaceCss(): string {
  return PRINT_FONTS.map(
    (font) =>
      `@font-face{font-family:"Atkinson Hyperlegible";font-style:normal;font-weight:${font.weight};font-display:block;` +
      `src:url(data:font/woff2;base64,${font.base64}) format("woff2");unicode-range:${font.unicodeRange}}`,
  ).join("\n");
}

/**
 * The look of the sheet: A4, light, with the cards and the slices kept whole. The bottom margin is where the exporter puts
 * the page number. The cards of the screen have `content-visibility: auto`, which can leave a card out of a print.
 */
export const PRINT_CSS = `
@page { size: A4; margin: ${top}mm ${right}mm ${bottom}mm ${left}mm }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact }
body.fdp { margin: 0; background: #fff; color: var(--fd-ink); font: 400 13px/1.45 var(--fd-font) }
.fdp h1, .fdp h2, .fdp h3 { margin: 0 0 8px; break-after: avoid; overflow-wrap: anywhere }
.fdp h1 { font-size: 28px; line-height: 1.2 }
.fdp h2 { font-size: 20px; line-height: 1.25 }
.fdp-cover { margin-bottom: 16px }
.fdp-meta { margin: 0 0 12px; color: var(--fd-ink-muted) }
.fdp-top { margin: 0; padding: 0; list-style: none }
.fdp-top__item { display: grid; grid-template-columns: auto 1fr; column-gap: 12px; margin: 0 0 10px; break-inside: avoid }
.fdp-top__title { margin: 0; font-weight: 700; overflow-wrap: anywhere }
.fdp-top__meta { margin: 2px 0 0; color: var(--fd-ink-muted); font-size: 12px; overflow-wrap: anywhere }
.fdp-section, .fdp-appendix { break-before: page }
.fdp-url { margin: 0 0 8px; color: var(--fd-ink-muted); overflow-wrap: anywhere }
.fdp-status { margin: 12px 0; padding: 10px 12px; border: 1px solid var(--fd-rule-strong); overflow-wrap: anywhere }
.fdp-slices { max-width: ${CONTENT_WIDTH_PX}px; margin: 8px 0 }
.fdp-slice { margin: 0 0 8px; break-inside: avoid }
.fdp-slice:not(:last-of-type) { break-after: page }
.fdp-slice__caption { margin: 0 0 4px; color: var(--fd-ink-muted); font-size: 12px; overflow-wrap: anywhere }
.fdp-slice__box { position: relative; overflow: hidden }
.fdp-slice__box img, .fdp-slice__box svg { position: absolute; display: block; max-width: none }
.fdp .fd-card { content-visibility: visible; contain-intrinsic-size: none; break-inside: avoid; border: 1px solid var(--fd-rule); margin: 0 0 8px }
.fdp-appendix h3 { margin: 14px 0 6px; font-size: 15px }
.fdp-appendix p, .fdp-appendix li { margin: 0 0 6px }
.fdp-appendix ul { margin: 0; padding-left: 18px }
`.trim();

/** The whole stylesheet of the printed report, in the order of the cascade. `embedFonts: false` leaves the fonts out. */
export function printCss(embedFonts: boolean): string {
  return [embedFonts ? fontFaceCss() : "", REPORT_CSS, PRINT_CSS]
    .filter((part) => part !== "")
    .join("\n");
}
