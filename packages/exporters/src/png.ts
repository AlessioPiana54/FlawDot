import type { ArtifactStore, ExporterPlugin } from "@flawdot/core-model";
import { copyPictures } from "./pictures.js";

/**
 * The annotated pictures of a report, as files that a person can keep: the picture of each page that has one, or only the
 * page that is asked for. The picture already has the circles and the legend in the language of the report, so this copies.
 */
export function createPngExporter(deps: { artifacts: ArtifactStore }): ExporterPlugin {
  return {
    id: "png",
    async export(report, options) {
      const { copied, skipped } = await copyPictures(report, deps.artifacts, options?.page);
      return {
        files: copied.map((picture) => ({ path: picture.path, mediaType: "image/png" })),
        ...(skipped.length === 0 ? {} : { skipped }),
      };
    },
  };
}
