# @flawdot/exporters

The files of a report that a person keeps: the annotated PNGs and a Markdown report.

```ts
import { createMarkdownExporter, createPngExporter } from "@flawdot/exporters";

const png = createPngExporter({ artifacts });
const markdown = createMarkdownExporter({ artifacts });

const { files, skipped } = await markdown.export(report);
```

Both are `ExporterPlugin`s (from `@flawdot/core-model`) that write into the `exports` folder of the run, through the
`ArtifactStore` that is given to them. `files` lists what was written (the main file first); `skipped` says which pages
have no picture and why (`failed`, `not_run`, `no_picture`).

## PNG

Copies the annotated picture of each finished page, or only the page in `options.page`. The picture is the one the kernel
drew, with the circles and the legend in the language of the report: it is copied, never drawn again. File names are
`<host>_<path>_<viewport>_<hash>.png`, with no date, so exporting again writes the same files.

## Markdown

Says what the PDF says (same numbers: it uses `@flawdot/report-view/model`), without the problems that were ignored and
without the comparison with the last run. It has the top problems, a section for each page and viewport with its picture,
scores and problems (one block for each rule when the page has groups), the method, and at the end a block
**Prompt for your AI assistant** for each problem, made by the same `fixPrompt` as the button on the screen. The pictures are
copied beside the document and referred to by their file name.

Text that comes from a page or from an AI is untrusted. It goes through `src/markdown-text.ts` (`esc`, `codeSpan`, `fence`)
and nowhere else is a Markdown character written around it, so a page cannot add a heading, a list, a link, a tag or an
image to the document. The test parses the result with `markdown-it` to prove it.

## Rules of the package

- It does not import React, Playwright, `sharp`, the kernel or the root of `@flawdot/report-view`; only `/model` and
  `/labels` (lint-enforced).
- The PDF exporter is a separate step: it needs a browser.
