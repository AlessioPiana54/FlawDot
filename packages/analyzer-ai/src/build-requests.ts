import { createHash } from "node:crypto";
import {
  AI_RESPONSE_JSON_SCHEMA,
  elementsInTile,
  type AiAnalysisRequest,
  type Capture,
  type Element,
  type ReportLanguage,
} from "@flawdot/core-model";
import { promptVersion, renderInstructions, type PromptPack } from "./pack.js";

interface TilePlan {
  readonly index: number;
  readonly imagePath: string;
  readonly elements: readonly Element[];
}

/**
 * The bands to ask about. A capture of Chromium always has tiles; one without them is asked about as a single band,
 * the whole marked image with every element.
 */
function planTiles(capture: Capture): TilePlan[] {
  if (capture.tiles === undefined) {
    return [{ index: 0, imagePath: capture.marked.path, elements: capture.elements }];
  }
  return capture.tiles.map((tile) => ({
    index: tile.index,
    imagePath: tile.image.path,
    elements: elementsInTile(capture.elements, tile),
  }));
}

/** Unique for the run, the analyzer, the page, the viewport and the tile, and short: `record_findings` takes up to 100. */
function requestIdFor(pack: PromptPack, capture: Capture, tile: number): string {
  const parts = [capture.runId, pack.id, capture.page.url, capture.viewport.name, tile];
  return `ai-${createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24)}`;
}

/**
 * One request for each tile of the page. It is a pure function of the pack and the capture: no clock, no random
 * number, the same order every time, because the key of a fixture is a hash of it (SPEC-ai-provider). What comes from
 * the page travels only in `elements` and `pageUrl`; the instructions are the text of the pack and nothing else.
 */
export function buildRequests(
  pack: PromptPack,
  capture: Capture,
  language: ReportLanguage,
): AiAnalysisRequest[] {
  const instructions = renderInstructions(pack, language);
  return planTiles(capture).map((tile) => ({
    requestId: requestIdFor(pack, capture, tile.index),
    runId: capture.runId,
    pageUrl: capture.page.url,
    viewport: capture.viewport.name,
    tile: tile.index,
    promptVersion: promptVersion(pack),
    analyzer: pack.id,
    language,
    instructions,
    image: { path: tile.imagePath, mediaType: "image/png" },
    // Listed field by field, never spread: the selector and anything added to `Element` later must not leave. The box
    // is copied, so a fulfiller that changes it cannot change the capture.
    elements: [...tile.elements]
      .sort((a, b) => a.mark - b.mark)
      .map(({ mark, tag, role, name, box }) => ({ mark, tag, role, name, box: { ...box } })),
    responseSchema: AI_RESPONSE_JSON_SCHEMA,
  }));
}
