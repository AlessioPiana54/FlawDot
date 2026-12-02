# @flawdot/analyzer-ai

The analyzers that look at a page with an AI: what they ask, and how their answers are joined. They **never ask the AI
themselves** (a fulfiller does, see `@flawdot/ai-provider`), so nothing in this package reaches the network.

For each page and viewport an analyzer builds one request for each tile of the marked screenshot (`AiAnalysisRequest`,
from `core-model`). The kernel hands the requests to a fulfiller, reads each answer with the shared `toDrafts` of
`core-model`, and joins the tiles with the `mergeTileDrafts` of the analyzer. This package depends on `core-model`
only (A1).

## What is in it

| Export                                                          | What it does                                                                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `uiVisualAnalyzer`, `uxUsabilityAnalyzer`, `conversionAnalyzer` | The three analyzers: the look of the page (category `ui`), the use of it (`ux`) and whether it leads a visitor to its goal (`conversion`). |
| `aiAnalyzers`                                                   | The three, in the order of the report: the look, the use, the goal. The kernel runs them in this order.                                    |
| `createAiAnalyzer(pack)`                                        | The factory: an analyzer is its pack and nothing else (`kind`, `id`, `category`, `ruleKeys`, `buildRequests`, `mergeTileDrafts`).          |
| `packById(id)`                                                  | The pack of an analyzer. Throws `INTERNAL` if there is none.                                                                               |
| `promptVersion(pack)`                                           | `ui-visual@1`: the id and the version of the pack. It goes in every request and in the key of every saved answer.                          |
| `renderInstructions(pack, l)`                                   | The text of the pack with the limits of `core-model` filled in, and one last line with the language of the report.                         |

What a request holds: the instructions (the text of the pack, nothing from the page), the image of the tile, the
elements of the tile as `mark`, `tag`, `role`, `name` and `box` (never the selector), the page URL, and the schema of the
answer. The elements are in the order of their marks and nothing in the request is random or timed, so the same capture
gives the same request, and the same fixture key. A capture with no tiles is asked about as one tile.

## The prompt packs

A pack is a file in `packs/<id>.md`, written by hand, with a front matter (`id`, `category`, `version`) and seven sections
in a fixed order: _Role and task_, _Rule keys_, _Severity_, _Do not report_, _Confidence_, _How to answer_, _Security_.
Each rule key is one line of the form ``- `key` | English label | Italian label | description``. The instructions are in
English; the language of the report is added as the last line. `src/pack.generated.ts` is made from the files, and nothing
reads them at run time, because the bundle of `flawdot mcp` has no folder beside it.

After changing a pack:

```
pnpm --filter @flawdot/analyzer-ai build:packs
pnpm prettier --write packages/analyzer-ai/src/pack.generated.ts
```

Three tests keep the files honest: `pack-sync` (the generated file is the one of the text), `pack-version` (the text and
the schema of the answer do not change under the same `version`) and the closed lists of rules of the three analyzers in `analyzers.test.ts`.

**The rules of the closed list and the `version`:**

- **Raise `version`** in the front matter for any change of meaning: a rule added, removed or renamed, a change of
  the limits (20 findings, 0.3 of confidence) or of the severity, a change of the schema of the answer. Then update
  `RELEASED` in `test/pack-version.test.ts`. A saved answer (a fixture) is keyed by the version, so the old ones stop
  matching: record them again.
- **A rule key is "ask first".** It is part of the fingerprint of a problem, so changing one changes every comparison
  with the history already stored.
- **A typo** may be fixed without a new version; say so in the commit.

## Things to know

- **The accessibility rules are not repeated.** The pack tells the AI what axe already checks, by name. That list is
  written by hand: this package may not import `analyzer-rules`. When the rules of axe change, check the section _Do not
  report_.
- **Three areas that do not overlap.** The _Do not report_ section of each pack names the analyzer that covers the rest, so
  that one defect is not counted twice: the look is `ui-visual`, the use is `ux-usability`, the goal is `conversion`. A
  sign-up or checkout form belongs to `conversion`, any other form to `ux-usability`. The rule keys are different in every
  pack, and a test checks it.
- **Two tiles, one problem.** `mergeTileDrafts` keeps one draft for the same element and the same rule, the one with the
  most confidence, because the fingerprint does not tell them apart. Two different problems of the whole page with the
  same rule key become one too.
- **The AI sees marks, not coordinates.** The boxes of the elements are in pixels of the whole page, and the image is one
  band of it, so the pack tells the AI to answer with the number in the circle only.

## Working on it

`pnpm --filter @flawdot/analyzer-ai test`. No test uses Chromium or the network (N1: `test/no-network.test.ts`). The
tests build a capture with `sampleCapture` and `sampleTiledCapture` of `@flawdot/test-support`, and write the fixtures
that they need in a temporary folder from the request that the analyzer really builds, so a change of the pack does not
leave old files behind. A1: the `src` of this package may import `core-model` only, and `.oxlintrc.json` makes the lint
fail otherwise; the tests may also use `ai-provider` and `test-support`.
