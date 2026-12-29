import type { ArtifactStore, ExporterPlugin } from "@flawdot/core-model";
import { labelsFor } from "@flawdot/report-view/labels";
import { stripForPrint } from "@flawdot/report-view/model";
import { markdownName } from "./file-names.js";
import { writeTextInto } from "./files.js";
import { renderMarkdown } from "./markdown-render.js";
import { copyPictures, pageKey } from "./pictures.js";

/**
 * The report of a run as a Markdown document, with the annotated pictures beside it. It says what the PDF says (the problems
 * that were ignored and the comparison with the last run are not in it) and ends with a prompt for each problem. It is
 * always the whole report: a page that is asked for does not make it shorter. The pictures are written first, so the
 * document never points to a file that is not there.
 */
export function createMarkdownExporter(deps: { artifacts: ArtifactStore }): ExporterPlugin {
  return {
    id: "markdown",
    async export(report) {
      const view = stripForPrint(report);
      const { copied, skipped } = await copyPictures(view, deps.artifacts);
      const pictures = new Map(copied.map((picture) => [pageKey(picture.page), picture.name]));
      const path = deps.artifacts.pathFor(view.run.id, "export", markdownName(view));
      await writeTextInto(path, renderMarkdown(view, labelsFor(view.run.language), pictures));
      return {
        files: [
          { path, mediaType: "text/markdown" },
          ...copied.map((picture) => ({ path: picture.path, mediaType: "image/png" })),
        ],
        ...(skipped.length === 0 ? {} : { skipped }),
      };
    },
  };
}
