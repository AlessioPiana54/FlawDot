// The printed report. It is a separate entry (`@flawdot/report-view/print`) so that a page never loads react-dom/server or
// the embedded fonts.
export { renderPrintHtml, type PrintOptions } from "./render.js";
export { PRINT_PAGE } from "../model/index.js";
