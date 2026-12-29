# @flawdot/report-view

The pieces of the report that a person reads: the screenshot with its numbered circles, the key of the sizes, the
problems as cards, and the scores. It is a private workspace package. It depends on `@flawdot/core-model` for the data
and on the browser entry of `@flawdot/annotation` for the circles, and on nothing else of FlawDot.

The components are only presentation. The data and the texts come in as props and the actions go out as callbacks: there
are no requests, no global state and no use of `window` or `document` while rendering, so the same components render in
a page and in Node (the printed report).

## The components

| Component     | What it shows                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `Plate`       | The screenshot with the circles over it, and a real button over each circle for the keyboard.             |
| `Legend`      | The key of the three sizes, with the severity as a word as well as a size.                                |
| `FindingCard` | One problem: number, title, severity, category, "Verified" or "AI suggestion", why, how to fix, evidence. |
| `FindingList` | The cards of a page in the order of the circles, the folded suggestions, the ignored and the fixed ones.  |
| `Scores`      | The score as a number and a word, the four categories, "—" for what was not analyzed, "n/a" for the rest. |

The selection is controlled by whoever uses them: pass `selectedId` and `onSelect`. An action that is not given has no
button, so the printed report passes none.

## The circles are the ones of the PNG

`Plate` lays the marks out and draws them with `layoutAnnotation` and `renderMarksBody`, the code that draws the PNG
(`@flawdot/annotation/browser`, which loads neither `sharp` nor any `node:` module). The drawing goes inside one SVG as big
as the screenshot, so the circles are where the PNG has them and they grow and shrink with the image. The key of the sizes
is the one under the plate (`Legend`); the layout still keeps room for the legend of the PNG so that no circle moves.

The density is `screenshot width / viewport width`, the formula of the annotator. Pass `scale` to `Plate` for a viewport
that is not one of the three defaults.

## The texts

`labelsFor("en" | "it")` gives the words around the problems (severities, categories, bands, "Why it matters", and so on).
The texts of the problems themselves are already in the language of the report. The words of the interface (Ignore,
Restore, Show N more) are in English (`UI`).

## The style

`@flawdot/report-view/report.css` has the look (the tokens of `DESIGN.md`). The components import no CSS. The colours and
the sizes of the circles are the ones of the PNG, and a test compares them; another checks the contrast of every pair of
text and background.

## Tests

`pnpm --filter @flawdot/report-view test`. The component tests run in jsdom with Testing Library and axe-core; jsdom has no
layout, so the colour contrast is checked on the tokens and not by axe. One test file runs with no DOM at all.

## The printed report

`@flawdot/report-view/print` has `renderPrintHtml(report, { labels, imageSrc })`: one complete HTML document, A4 and light,
with its style and its fonts inside it. It has the cover (site, date in UTC, score, top problems), every page at every
viewport (scores, screenshot with the circles, problems) and the method (weights, formula, where the problems come from).
It leaves out what the user ignored and the comparison with the last run, and it has no page numbers: the exporter puts
them in the footer of the PDF.

- It runs in Node with no browser and no network. It reads the date from the report, never from the clock.
- A screenshot that is taller than a page is cut in slices by the print view itself, each with its caption "page · viewport
  (2/3)". Each slice shows the same picture and the same drawing of the marks through a window, so a circle that a cut goes
  through is drawn on both slices; a cut is moved above a circle when that costs little.
- `imageSrc(path)` gives the address of a screenshot from its path in the report. The picture is written once for each
  slice, so give a short address that the browser can load (a route that the exporter answers) and not a `data:` address.
- The fonts (Atkinson Hyperlegible, latin and latin-ext, 400 and 700) are inside the document. `pnpm --filter
@flawdot/report-view generate:print` writes them, and the stylesheet of the screen, into `src/print/assets.generated.ts`.
- The page, the margins and the width of the printable area are `PRINT_PAGE` (exported); the exporter gives the same margins
  to `page.pdf`, with `preferCSSPageSize` and `printBackground`.

`@flawdot/report-view/model` has the facts behind it, with no React: `stripForPrint`, `topProblems`, `hostOf`, `utcStamp`,
`appendixFacts`, `planSlices`. The Markdown export reads them too, so the three formats say the same numbers.
