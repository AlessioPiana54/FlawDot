// The model of the printed report: plain data and no React, so that the Markdown export shows the same numbers.
export { appendixFacts, type AppendixFacts } from "./appendix.js";
export { hostOf, pageLabel, topProblems, utcStamp, type TopProblem } from "./cover.js";
export { PRINT_PAGE, displayWidthOf, marksIn, planSlices, type Slice } from "./slices.js";
export { stripForPrint } from "./strip.js";
