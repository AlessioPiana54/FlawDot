// The part of @flawdot/annotation that a web page can import: it loads neither sharp nor any node: module. The report
// uses it to lay out and draw the marks with the same code that draws them on the PNG.
export { layoutAnnotation, type Annotation, type PlacedMark } from "./layout.js";
export type { LayoutImage } from "./geometry.js";
export { renderMarksBody, renderMarksSvg } from "./svg.js";
export { DEFAULT_THEME, type MarkTheme } from "./theme.js";
