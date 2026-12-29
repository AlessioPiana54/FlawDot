# Graph Report - FlawDot (2026-12-29)

## Corpus Check

- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 4741 nodes · 13450 edges · 183 communities (177 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 177 edges (avg confidence: 0.85)

## Community Hubs (Navigation)

- capture: capture/test/support/fakes.t / capture/test/support/fixture
- exporters: ReportData / markdown.test.ts
- capture: ref_node_path / ref_node_os
- discovery: find-pages.test.ts / find-pages-rendered.test.ts
- report-view: print-render.test.tsx / render.tsx
- discovery: find-pages.ts / AbortSignalLike
- storage: ref_node_fs / secrets.support.ts
- kernel: makeKernel() / makePlan()
- capture: capture.ts / ref_playwright_core
- storage: src/artifact-store.ts / createDirectoryArtifactStore
- mcp-server: connect.ts / connect()
- capture: capture/src/index.ts / capture/src/login.ts
- cli: compose-core.ts / compose-core-storage.test.ts
- cli: e2e-ui/harness.ts / compose-web.ts
- storage: db.ts / sqlite/storage.ts
- capture: FlawDotError / originOf()
- kernel: src/fixtures.ts / runId()
- core-model: core-model/src/ports.ts / RunId
- storage: storage/src/index.ts / create.ts
- mcp-server: result.ts / mcp-server/src/server.ts
- report-view: labels/index.ts / FindingList.tsx
- kernel: steps.ts / task.ts
- kernel: run.ts / retry.ts
- mcp-server: mcp-server/test/progress.tes / login-wait.test.ts
- capture: @flawdot/capture / @flawdot/storage
- mcp-server: tool.ts / next.ts
- test-support: test-support/src/index.ts / src/harness.ts
- core-model: domain.ts / contracts.test.ts
- web-ui: running.test.tsx / Running.tsx
- discovery: markup.ts / scanTags()
- mcp-server: discoveries.ts / mcp-server/test/discover.tes
- kernel: @flawdot/core-model / @types/node
- report-view: browser.ts / finding-list.test.tsx
- web-ui: web-ui/package.json / devDependencies
- mcp-server: core-model/src/index.ts / mcp-server/src/format.ts
- discovery: skeleton.ts / templates.ts
- report-view: PrintSection.tsx / slices.ts
- annotation: layout.ts / layout.test.ts
- discovery: find-pages-more-links.test.t / inspect-rendered.test.ts
- exporters: markdown-render.ts / model/index.ts
- analyzer-rules: adapter.test.ts / analyzer.test.ts
- cli: cli/package.json / devDependencies
- core-model: finding.ts / finding.test.ts
- .github: security.yml / steps
- analyzer-rules: adapter.ts / analyzer.ts
- ai-provider: ai-provider/test/record.test / ai-provider/test/no-network.
- analyzer-rules: catalog.ts / default-catalog.test.ts
- capture: stabilize.ts / stabilize.test.ts
- kernel: kernel/src/report.ts / Finding
- discovery: src/discover.ts / rendered.ts
- kernel: flawdot.ts / kernel/src/index.ts
- web-server: web-server/src/index.ts / web-server/src/server.ts
- .github: steps / check
- package.json: package.json / scripts
- analyzer-rules: analyzer-rules/package.json / axe-core
- storage: restrict.ts / Restrict
- annotation: annotator.test.ts / golden.test.ts
- kernel: kernel/test/support/fakes.ts / flawdot.test.ts
- analyzer-ai: ai-analysis.test.ts / ai-analysis.ts
- storage: sqlite.support.ts / sqlite.private.test.ts
- mcp-server: support/report.ts / set-finding-state.test.ts
- cli: run-mcp.test.ts / support/io.ts
- storage: extract-glyphs.mjs / secret-store.child.mjs
- capture: navigation.ts / checkArrival()
- ai-provider: sampleAiRequest() / helpers.ts
- capture: frames.ts / frames.test.ts
- web-ui: report.test.tsx / app.test.tsx
- analyzer-ai: parse-pack.ts / parsePackMarkdown()
- capture: raw.ts / SELECTOR_MAX
- kernel: ai-limits.test.ts / parseAiResponse()
- core-model: scoring.ts / scoring.test.ts
- web-server: routes.ts / hono
- ai-provider: abort.ts / mcp-fulfiller.ts
- ai-provider: ai-provider/src/index.ts / claude.ts
- mcp-server: format-site.ts / cancel.ts
- ai-provider: fixture-file.ts / record.ts
- web-server: api.ts / api.test.ts
- exporters: report-view/test/support/fix / exporters/test/support/fixtu
- kernel: finding-state.ts / load-report.ts
- analyzer-rules: evidence.ts / dataOf()
- exporters: exporters/package.json / @flawdot/storage
- mcp-server: mcp-server/package.json / @modelcontextprotocol/client
- kernel: vitest / facade.test.ts
- web-ui: Report.tsx / Report()
- report-view: @flawdot/report-view / renderMarksSvg / renderMarks
- web-ui: createRoutes() / new-analysis.test.tsx
- web-ui: routes.tsx / react-router
- analyzer-ai: analyzers.ts / analyzer-ai/src/index.ts
- capture: login.browser.test.ts / login-storage.browser.test.t
- capture: set-of-marks.ts / set-of-marks-cut.test.ts
- report-view: report-view/package.json / react-dom
- core-model: record-fixtures.record.ts / runIdSchema
- core-model: ai-request.ts / ai-request.test.ts
- core-model: analysis.ts / core-model/src/report.ts
- kernel: ai-session.ts / ai-session.limits.test.ts
- web-ui: api-client.ts / ApiError
- analyzer-rules: axe-results.ts / parseAxeResults()
- core-model: core-model/src/errors.ts / schemas.ts
- web-server: api/files.ts / deps.ts
- web-server: app.ts / security.test.ts
- scripts: check-task.mjs / bail()
- analyzer-ai: src/pack.ts / build-requests.ts
- annotation: ReportLanguage / legend.ts
- annotation: svg.ts / renderMarksBody()
- web-server: web-server/package.json / @flawdot/kernel
- discovery: fetch-http.test.ts / fetch-http-gzip.test.ts
- analyzer-ai: analyzer-ai/package.json / devDependencies
- capture: capture/package.json / playwright-core
- cli: discovery-store.ts / discovery-store.test.ts
- tsconfig.base.json: compilerOptions / tsconfig.base.json
- analyzer-rules: analyzer-rules/test/support/ / test-support/test/listen.tes
- annotation: annotator.ts / theme.ts
- capture: capture-marked.browser.test. / capture-viewports.browser.te
- web-ui: NewAnalysis.tsx / NewAnalysis()
- ai-provider: provider-fulfiller.ts / run-record.ts
- analyzer-ai: FindingDraft / create-ai-analyzer.ts
- analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t
- annotation: annotation/package.json / dependencies
- web-ui: Settings.tsx / ApiClient
- ai-provider: fake-provider.ts / fixture-key.ts
- core-model: core-model/src/estimate.ts / estimate.test.ts
- scripts: diff-coverage.mjs / addLine()
- ai-provider: ai-provider/package.json / @anthropic-ai/sdk
- core-model: numbering.test.ts / numbering.ts
- discovery: discovery/package.json / dependencies
- web-ui: main.tsx / download-link.test.tsx
- test-support: test-support/package.json / dependencies
- analyzer-rules: principle.ts / analyzer-rules/src/index.ts
- annotation: golden.ts / annotation/test/support/pixe
- capture: frame-geometry.ts / frame-geometry.test.ts
- core-model: core-model/package.json / dependencies
- mcp-server: RunRegistry / RunHandle
- .oxlintrc.json: .oxlintrc.json / rules
- analyzer-ai: conversion prompt pack v3 / ux-usability prompt pack v4
- capture: src/measure-path.ts / boxOfPath()
- core-model: src/settings.ts / settings.test.ts
- core-model: sha256.ts / sha256Hex()
- capture: rendered-support.test.ts / same-origin-route.ts
- core-model: events.ts / events.test.ts
- core-model: marks.ts / marks.test.ts
- web-server: web-server/test/listen.test. / ref_node_http
- analyzer-rules: severity.ts / severity.test.ts
- capture: RawElement / collect.ts
- kernel: report-groups.ts / CATEGORIES
- core-model: element-path.ts / parseSelectorPath()
- report-view: compilerOptions / report-view/tsconfig.json
- web-ui: compilerOptions / web-ui/tsconfig.json
- scripts: bench-gate.mjs / bail()
- scripts: floor-guard.mjs / scan()
- ai-provider: ai-provider/tsconfig.json / compilerOptions
- analyzer-ai: analyzer-ai/tsconfig.json / compilerOptions
- analyzer-rules: analyzer-rules/tsconfig.json / compilerOptions
- annotation: annotation/tsconfig.json / compilerOptions
- capture: capture/tsconfig.json / compilerOptions
- discovery: discovery/tsconfig.json / compilerOptions
- mcp-server: mcp-server/tsconfig.json / compilerOptions
- report-view: generate-print-assets.mjs / fonts
- test-support: test-support/tsconfig.json / compilerOptions
- core-model: plugins.ts / SkippedPage
- exporters: exporters/tsconfig.json / compilerOptions
- kernel: kernel/tsconfig.json / compilerOptions
- storage: storage/tsconfig.json / compilerOptions
- web-server: web-server/tsconfig.json / compilerOptions
- pnpm-workspace.yaml: pnpm-workspace.yaml / overrides
- core-model: ArtifactStore / LoginSessionDeps
- core-model: @flawdot/core-model README / parseOrThrow and strict Zod
- core-model: core-model/tsconfig.json / compilerOptions
- capture: marked.test.ts / pngBytes()
- cli: scripts / build
- storage: sqlite.boundary.test.ts / files()
- test-support: CountingSignal / .abort()
- README.md: Code map (assets/code-map.sv / FlawDot (README overview)
- ai-provider: @flawdot/ai-provider package / Fixture files (answer, error
- cli: ../../tsconfig.base.json / cli/tsconfig.json
- cli: compilerOptions / outDir
- storage: sqlite.hold-lock.mjs / { DatabaseSync }
- web-server: @flawdot/web-server package / createWebServer / createWebA
- analyzer-ai: @flawdot/analyzer-ai / createAiAnalyzer factory and
- core-model: core-model/test/tiles.test.t / at()
- discovery: same-origin.test.ts / reply()
- test-support: @flawdot/test-support / Contract suites runXContract
- tsconfig.json: tsconfig.json / files

## God Nodes (most connected - your core abstractions)

1. `vitest` - 345 edges
2. `FlawDotError` - 224 edges
3. `originOf()` - 52 edges
4. `AbortSignalLike` - 50 edges
5. `ReportData` - 41 edges
6. `Finding` - 37 edges
7. `RunId` - 36 edges
8. `createUrlCapture()` - 35 edges
9. `connect()` - 34 edges
10. `ProjectId` - 33 edges

## Surprising Connections (you probably didn't know these)

- `FlawDotError` --calls--> `brokenBrowser()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/cli/test/compose-core-storage.test.ts
- `FlawDotError` --calls--> `brokenBrowser()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/cli/test/compose-core.test.ts
- `FlawDotError` --calls--> `checkCase()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/storage/src/artifact-store.ts
- `FlawDotError` --calls--> `checkName()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/storage/src/artifact-store.ts
- `AbortSignalLike` --references--> `Deps` [EXTRACTED]
  packages/core-model/src/ports.ts → packages/capture/src/frames.ts

## Import Cycles

- None detected.

## Hyperedges (group relationships)

- **Packages in an analysis run** — packages_kernel_readme_execute_run, packages_capture_readme, packages_analyzer_rules_readme, packages_storage_readme [EXTRACTED 1.00]
- **Sealed secrets and logins storage** — packages_storage_readme_secret_store, packages_storage_readme_key_vault, packages_storage_readme_artifact_store [EXTRACTED 1.00]
- **Three AI analyzer prompt packs sharing one structure** — packages_analyzer_ai_packs_ui_visual_pack, packages_analyzer_ai_packs_ux_usability_pack, packages_analyzer_ai_packs_conversion_pack [EXTRACTED 1.00]
- **Report view components** — packages_report_view_readme_plate, packages_report_view_readme_legend, packages_report_view_readme_findingcard, packages_report_view_readme_findinglist, packages_report_view_readme_scores [EXTRACTED 1.00]
- **Adapters of core-model ports** — packages_capture_readme, packages_storage_readme [INFERRED 0.85]
- **Shared circle drawing across PNG, screen and print** — packages_annotation_readme_rendermarkssvg, packages_report_view_readme_plate, packages_report_view_readme_print [INFERRED 0.85]

## Communities (183 total, 6 thin omitted)

### Community 0 - "capture: capture/test/support/fakes.t / capture/test/support/fixture"

Cohesion: 0.05
Nodes (60): harness, LEVELS, kit, kit, kit, Visit, harness, mobileSharp (+52 more)

### Community 1 - "exporters: ReportData / markdown.test.ts"

Cohesion: 0.07
Nodes (51): ExporterPlugin, ReportData, hashOf(), hostSlug(), markdownName(), pdfName(), pngName(), slug() (+43 more)

### Community 2 - "capture: ref_node_path / ref_node_os"

Cohesion: 0.04
Nodes (37): folder(), LIMITS, SCRIPT, SCRIPT, node(), Options, quick(), SCRIPT (+29 more)

### Community 3 - "discovery: find-pages.test.ts / find-pages-rendered.test.ts"

Cohesion: 0.07
Nodes (50): FindPagesOptions, accurate, discover(), SITE, at(), drawn(), run(), SHELL (+42 more)

### Community 4 - "report-view: print-render.test.tsx / render.tsx"

Cohesion: 0.06
Nodes (51): labelsFor(), AppendixFacts, appendixFacts(), ascending(), nameOf(), confidenceOf(), hostOf(), pageLabel() (+43 more)

### Community 5 - "discovery: find-pages.ts / AbortSignalLike"

Cohesion: 0.08
Nodes (61): DiscoveryNote, AbortSignalLike, crawl(), CrawlInput, CrawlResult, concatenate(), createFetchHttpClient(), FetchHttpOptions (+53 more)

### Community 6 - "storage: ref_node_fs / secrets.support.ts"

Cohesion: 0.05
Nodes (44): child, newFolder, Said, createMemoryKeyVault(), SESSION_FILE_MAX_BYTES, newFolder, other, setup() (+36 more)

### Community 7 - "kernel: makeKernel() / makePlan()"

Cohesion: 0.09
Nodes (45): byok, ux, empty, tiled(), ux, conversion, plan(), tiledInput() (+37 more)

### Community 8 - "capture: capture.ts / ref_playwright_core"

Cohesion: 0.05
Nodes (39): readAriaSnapshot(), CAPTURE_TIMEOUT_MS, createUrlCapture(), SettleInput, UrlCaptureDeps, Deadline, deadlineSignal(), DocumentWatch (+31 more)

### Community 9 - "storage: src/artifact-store.ts / createDirectoryArtifactStore"

Cohesion: 0.07
Nodes (46): RenderedLinksDeps, KeyVault, parseSessionText(), SESSION_LIMITS, SessionState, cookie(), state(), checkCase() (+38 more)

### Community 10 - "mcp-server: connect.ts / connect()"

Cohesion: 0.07
Nodes (27): AnalysisPlan, start(), start(), LOCAL, SHOP, start(), PROJECT, start() (+19 more)

### Community 11 - "capture: capture/src/index.ts / capture/src/login.ts"

Cohesion: 0.06
Nodes (41): BrowserProvider, createChromiumProvider(), LAUNCH_FAILED, withContext(), readSessionStorage(), reportSessionStorage(), restoreSessionStorage(), createLoginSession() (+33 more)

### Community 12 - "cli: compose-core.ts / compose-core-storage.test.ts"

Cohesion: 0.05
Nodes (24): composeCore(), CoreGraph, CoreOptions, KernelOptions, composeMcp(), McpOptions, MainDeps, describe() (+16 more)

### Community 13 - "cli: e2e-ui/harness.ts / compose-web.ts"

Cohesion: 0.06
Nodes (25): CALL, MESSAGE, Seen, expectNoSeriousViolations(), fakeAi(), FixtureSite, Harness, memorySecrets() (+17 more)

### Community 14 - "storage: db.ts / sqlite/storage.ts"

Cohesion: 0.09
Nodes (39): Settings, createSettingsRepository(), SettingsStorage, mergeSettings(), checkStored(), { DatabaseSync: Database }, makePrivate(), openOnce() (+31 more)

### Community 15 - "capture: FlawDotError / originOf()"

Cohesion: 0.09
Nodes (38): settleAndRead(), createGuard(), within(), openClosedDetails(), readRenderedPage(), RenderedPageLimits, RenderedPageReport, cannotOpen() (+30 more)

### Community 16 - "kernel: src/fixtures.ts / runId()"

Cohesion: 0.09
Nodes (37): AI_AXE_EQUIVALENTS, findingSchema, markIdSchema, dedupeAiAgainstRules(), compare(), found(), ignored(), page() (+29 more)

### Community 17 - "core-model: core-model/src/ports.ts / RunId"

Cohesion: 0.09
Nodes (25): Project, Run, ViewportName, FindingState, FindingId, ProjectId, RunId, AnnotatorCapture (+17 more)

### Community 18 - "storage: storage/src/index.ts / create.ts"

Cohesion: 0.10
Nodes (34): SecretStore, createInMemorySecretStore(), API_KEY_MAX_LENGTH, assertApiKey(), connect(), createSecretStore(), fileFirst(), KeyringModule (+26 more)

### Community 19 - "mcp-server: result.ts / mcp-server/src/server.ts"

Cohesion: 0.08
Nodes (31): ERROR_CODES, @modelcontextprotocol/server, ConfirmDeps, createConfirm(), ElicitRequest, ElicitResponse, INSTRUCTIONS, ImageReader (+23 more)

### Community 20 - "report-view: labels/index.ts / FindingList.tsx"

Cohesion: 0.10
Nodes (26): ReportPage, CopiedPicture, badgeOf(), FindingCard(), FindingCardProps, FindingList(), FindingListProps, KEYS_TO_MOVE (+18 more)

### Community 21 - "kernel: steps.ts / task.ts"

Cohesion: 0.07
Nodes (25): Viewport, FlawDotErrorShape, toErrorShape(), assertLimit(), Limit, namesOfFindings(), mapPool(), CAPTURE_MAX_CONCURRENT (+17 more)

### Community 22 - "kernel: run.ts / retry.ts"

Cohesion: 0.10
Nodes (36): RunSummary, AiMode, CaptureOutcome, RunStatus, Clock, cancelRun(), CancelRunDeps, DEFAULT_LIVENESS (+28 more)

### Community 23 - "mcp-server: mcp-server/test/progress.tes / login-wait.test.ts"

Cohesion: 0.08
Nodes (26): singlePagePlan(), ProgressEvent, defaultSettings(), invalid(), options, createLoginRegistry(), PendingLogin, createRequestQueue() (+18 more)

### Community 24 - "capture: @flawdot/capture / @flawdot/storage"

Cohesion: 0.06
Nodes (43): @flawdot/analyzer-rules, axe-core run on live page, Placing axe elements on capture marks (markForBox), @flawdot/capture, Capture error codes (LOGIN_REQUIRED, UNREACHABLE, TIMEOUT), Iframe reading (|> selectors), LivePage and boxOf, createLoginSession (manual login) (+35 more)

### Community 25 - "mcp-server: tool.ts / next.ts"

Cohesion: 0.13
Nodes (30): httpUrlSchema, viewportNameSchema, parseOrThrow(), findProblem(), allCapturesFailed(), describeStarted(), refOf(), describeProjects() (+22 more)

### Community 26 - "test-support: test-support/src/index.ts / src/harness.ts"

Cohesion: 0.11
Nodes (26): AiFulfillerFactory, AiFulfillerFixture, runAiFulfillerContract(), AiProviderFactory, AiProviderFixture, ALL_KINDS, EXTENSIONS, KINDS (+18 more)

### Community 27 - "core-model: domain.ts / contracts.test.ts"

Cohesion: 0.08
Nodes (31): AI_TIERS, boxSchema, captureOutcomeSchema, captureSchema, captureTruncationSchema, ELEMENT_NAME_MAX, elementSchema, hasNoDuplicates() (+23 more)

### Community 28 - "web-ui: running.test.tsx / Running.tsx"

Cohesion: 0.07
Nodes (27): applyEvent(), axes(), Cell, CellPhase, emptyCell(), Progress, seedProgress(), spentUsd() (+19 more)

### Community 29 - "discovery: markup.ts / scanTags()"

Cohesion: 0.08
Nodes (29): decodeEntities(), findCode(), indexOfClosing(), isLetter(), isNameChar(), isSpace(), isXmlNameChar(), isXmlNameStart() (+21 more)

### Community 30 - "mcp-server: discoveries.ts / mcp-server/test/discover.tes"

Cohesion: 0.08
Nodes (21): analysisPlanSchema, hasNoDuplicates(), pagesPlan(), PageTarget, canonicalAddress(), routeOf(), DiscoveryResult, invalid() (+13 more)

### Community 31 - "kernel: @flawdot/core-model / @types/node"

Cohesion: 0.06
Nodes (39): devDependencies, @flawdot/test-support@workspace:_, @types/node@24.19.2, @flawdot/core-model@workspace:_, @flawdot/test-support@workspace:_, @types/node@24.19.2, dependencies, @flawdot/core-model@workspace:_ (+31 more)

### Community 32 - "report-view: browser.ts / finding-list.test.tsx"

Cohesion: 0.07
Nodes (27): imageOf(), layoutPlate(), Plate(), en, ai1, ai2, ai3, en (+19 more)

### Community 33 - "web-ui: web-ui/package.json / devDependencies"

Cohesion: 0.06
Nodes (39): @flawdot/web-server@workspace:*, @flawdot/web-server, devDependencies, @fontsource/atkinson-hyperlegible@5.3.0, jsdom@31.3.0, @testing-library/dom@10.4.2, @testing-library/react@16.3.3, @types/node@24.19.2 (+31 more)

### Community 34 - "mcp-server: core-model/src/index.ts / mcp-server/src/format.ts"

Cohesion: 0.12
Nodes (35): cleanText(), flattenText(), formatNumbers(), quoteText(), selectorTail(), FindingQuery, FoundProblem, ADDRESS_MAX (+27 more)

### Community 35 - "discovery: skeleton.ts / templates.ts"

Cohesion: 0.10
Nodes (30): inspectTemplates(), add(), languageCode(), languageForms(), MAX_LANGUAGES, isId(), isMarker(), isRootLike() (+22 more)

### Community 36 - "report-view: PrintSection.tsx / slices.ts"

Cohesion: 0.10
Nodes (27): PlateLayout, Legend(), CONTENT_WIDTH_PX, discOf(), displayWidthOf(), extentOf(), marksIn(), MIN_CUT_FRACTION (+19 more)

### Community 37 - "annotation: layout.ts / layout.test.ts"

Cohesion: 0.09
Nodes (37): distanceToRect(), distanceToSegment(), LayoutImage, Point, Rect, Arrow, byNumber(), Candidate (+29 more)

### Community 38 - "discovery: find-pages-more-links.test.t / inspect-rendered.test.ts"

Cohesion: 0.08
Nodes (28): never(), DiscoverOptions, RenderedLinks, RenderedPage, createUrlDiscovery(), createRenderSession(), at(), discover() (+20 more)

### Community 39 - "exporters: markdown-render.ts / model/index.ts"

Cohesion: 0.13
Nodes (23): appendixLines(), entriesOf(), entryLines(), pageLines(), pageScores(), renderMarkdown(), scoreOf(), codeSpan() (+15 more)

### Community 40 - "analyzer-rules: adapter.test.ts / analyzer.test.ts"

Cohesion: 0.09
Nodes (20): ParsedAxeResults, ParsedNode, ParsedViolation, evidenceFor(), convert(), deps, saved, convert() (+12 more)

### Community 41 - "cli: cli/package.json / devDependencies"

Cohesion: 0.07
Nodes (35): @flawdot/ai-provider, @flawdot/capture, bin, flawdot, devDependencies, @flawdot/ai-provider@workspace:_, @flawdot/analyzer-ai@workspace:_, @flawdot/analyzer-rules@workspace:* (+27 more)

### Community 42 - "core-model: finding.ts / finding.test.ts"

Cohesion: 0.08
Nodes (29): Comparison, COMPARISONS, comparisonSchema, FindingContext, findingDraftSchema, FindingStateChange, findingStateSchema, fingerprint() (+21 more)

### Community 43 - ".github: security.yml / steps"

Cohesion: 0.07
Nodes (33): concurrency, cancel-in-progress, group, name, runs-on, steps, timeout-minutes, jobs (+25 more)

### Community 44 - "analyzer-rules: adapter.ts / analyzer.ts"

Cohesion: 0.12
Nodes (28): axeOffenders(), axeResultsToDrafts(), byPosition(), ConvertDeps, draftFor(), firstText(), isDocumentRoot(), NODES_LOOKED_AT_MAX (+20 more)

### Community 45 - "ai-provider: ai-provider/test/record.test / ai-provider/test/no-network."

Cohesion: 0.08
Nodes (15): createClaudeProvider(), callFor(), userTextOf(), KEY, MESSAGE, PNG, PNG, provider() (+7 more)

### Community 46 - "analyzer-rules: catalog.ts / default-catalog.test.ts"

Cohesion: 0.09
Nodes (24): AXE_TAGS, runAxe(), axeEntrySchema, axeItalianTexts(), CatalogSources, createRuleCatalog(), emptyCatalog, LANGUAGES (+16 more)

### Community 47 - "capture: stabilize.ts / stabilize.test.ts"

Cohesion: 0.11
Nodes (21): BANNER_RULES, BannerRules, hidingStyleFor(), applyStyle(), HideBannersArgument, hideConsentBanners(), collectCandidates(), LazyArgument (+13 more)

### Community 48 - "kernel: kernel/src/report.ts / Finding"

Cohesion: 0.11
Nodes (15): Finding, compareRuns(), groupByFingerprint(), lookedAt(), RunComparison, RunFindings, scopeOf(), byNumberThenId() (+7 more)

### Community 49 - "discovery: src/discover.ts / rendered.ts"

Cohesion: 0.08
Nodes (12): Option, extractLinks(), MAX_LINKS_PER_PAGE, resolve(), RENDER_FIRST_LEVEL, RENDER_PAGE_CAP, RENDER_TOTAL_MS, RenderedRead (+4 more)

### Community 50 - "kernel: flawdot.ts / kernel/src/index.ts"

Cohesion: 0.09
Nodes (12): CancelRunOutcome, createEventChannel(), EventChannel, SetFindingStateResult, createFlawDot(), startHandle(), FlawDot, FlawDotDeps (+4 more)

### Community 51 - "web-server: web-server/src/index.ts / web-server/src/server.ts"

Cohesion: 0.15
Nodes (26): createApi(), ErrorBody, errorBody(), fail(), handleError(), STATUS_OF_CODE, allowedHosts(), CHANGES_STATE (+18 more)

### Community 52 - ".github: steps / check"

Cohesion: 0.06
Nodes (31): name, runs-on, steps, strategy, timeout-minutes, concurrency, cancel-in-progress, group (+23 more)

### Community 53 - "package.json: package.json / scripts"

Cohesion: 0.07
Nodes (31): devDependencies, oxlint@1.94.0, oxlint-tsgolint@7.0.2007, prettier@3.10.1, typescript@7.0.2, vitest@5.1.0, @vitest/coverage-v8@5.1.0, engines (+23 more)

### Community 54 - "analyzer-rules: analyzer-rules/package.json / axe-core"

Cohesion: 0.08
Nodes (31): dependencies, axe-core@4.14.1, @axe-core/playwright@4.14.0, @flawdot/core-model@workspace:_, playwright-core@1.65.1, zod@4.6.7, devDependencies, @flawdot/capture@workspace:_ (+23 more)

### Community 55 - "storage: restrict.ts / Restrict"

Cohesion: 0.10
Nodes (23): ArtifactStoreOptions, failure(), pathOf(), PrivateTextFilesOptions, publishExclusively(), removeStaleTemporaries(), RENAME_BUSY, RENAME_PAUSES_MS (+15 more)

### Community 56 - "annotation: annotator.test.ts / golden.test.ts"

Cohesion: 0.13
Nodes (24): createSharpAnnotator(), annotate(), folder, IMAGE, edges, folder, links(), PAGE_BLOCKS (+16 more)

### Community 57 - "kernel: kernel/test/support/fakes.ts / flawdot.test.ts"

Cohesion: 0.08
Nodes (10): AnalyzerCall, AnnotatorOptions, Answer, CaptureCall, FakeAiAnalyzerOptions, fakeIds(), KernelOptions, makeCapture() (+2 more)

### Community 58 - "analyzer-ai: ai-analysis.test.ts / ai-analysis.ts"

Cohesion: 0.11
Nodes (20): API_HOST, KEY_START, SDK, sourceFiles, src, ANSWERS, hostilePage(), finding() (+12 more)

### Community 59 - "storage: sqlite.support.ts / sqlite.private.test.ts"

Cohesion: 0.10
Nodes (11): pages, createSqliteStorage(), create(), FILES, { newHome }, { newHome, open }, { newHome, open }, HeldLock (+3 more)

### Community 60 - "mcp-server: support/report.ts / set-finding-state.test.ts"

Cohesion: 0.14
Nodes (19): describeReport(), PREVIOUS, withComparison(), textOfPage(), FP, savedRun(), FP_A, FP_B (+11 more)

### Community 61 - "cli: run-mcp.test.ts / support/io.ts"

Cohesion: 0.13
Nodes (14): timeOnce(), Io, main(), parse(), setup(), connected(), fakeCore(), forever() (+6 more)

### Community 62 - "storage: extract-glyphs.mjs / secret-store.child.mjs"

Cohesion: 0.09
Nodes (19): bytes, characters, digitCell, digitHeight, font, [fontPath, toolFolder], glyphs, lines (+11 more)

### Community 63 - "capture: navigation.ts / checkArrival()"

Cohesion: 0.16
Nodes (20): countDeclaredLanguages(), countLoginPasswordFields(), countModalPasswordFields(), ArrivalPage, ArrivalResponse, checkArrival(), checkLoginOverPage(), differingLanguagePrefixes() (+12 more)

### Community 64 - "ai-provider: sampleAiRequest() / helpers.ts"

Cohesion: 0.13
Nodes (15): folder(), folder(), answer, busy, folderWithAnswer(), makeTempDir(), never(), scriptedProvider() (+7 more)

### Community 65 - "capture: frames.ts / frames.test.ts"

Cohesion: 0.13
Nodes (22): childOrigin(), Deps, FRAME_DEPTH_MAX, FRAME_MS, FRAME_READ_ROUNDS, FrameReader, FRAMES_MAX, FRAMES_TOTAL_MS (+14 more)

### Community 66 - "web-ui: report.test.tsx / app.test.tsx"

Cohesion: 0.10
Nodes (21): open(), STATUS, ai, build(), fixedOne, ignoredOne, open(), previous (+13 more)

### Community 67 - "analyzer-ai: parse-pack.ts / parsePackMarkdown()"

Cohesion: 0.14
Nodes (21): entries, OUTPUT, PACKS, RuleKeySpec, CATEGORY_OF, fail(), FRONT_KEYS, normalizeSource() (+13 more)

### Community 68 - "capture: raw.ts / SELECTOR_MAX"

Cohesion: 0.16
Nodes (21): cutText(), FRAMES_LISTED_MAX, isNumber(), isRecord(), isScale(), isTextOrNull(), KINDS, NAME_RAW_MAX (+13 more)

### Community 69 - "kernel: ai-limits.test.ts / parseAiResponse()"

Cohesion: 0.11
Nodes (19): AiFulfillment, parseAiResponse(), analyzers(), empty, pages(), plan(), url(), answerWith() (+11 more)

### Community 70 - "core-model: scoring.ts / scoring.test.ts"

Cohesion: 0.13
Nodes (22): toFinding(), Band, band(), bandSchema, categoryPenalty(), categoryScore(), CategoryWeights, DEFAULT_WEIGHTS (+14 more)

### Community 71 - "web-server: routes.ts / hono"

Cohesion: 0.10
Nodes (14): readBody(), readParam(), createAttemptLimit(), createRunRegistry(), RunRegistry, discoveryBody, exportBody, historyQuery (+6 more)

### Community 72 - "ai-provider: abort.ts / mcp-fulfiller.ts"

Cohesion: 0.13
Nodes (13): cancelled(), raceAbort(), RaceOptions, Sleep, sleep(), onAbort(), throwIfAborted(), timedOut() (+5 more)

### Community 73 - "ai-provider: ai-provider/src/index.ts / claude.ts"

Cohesion: 0.14
Nodes (15): AnthropicTransportOptions, classifyFailure(), createAnthropicTransport(), ClaudeCall, ClaudeProviderOptions, ClaudeReply, ClaudeTransport, LANGUAGE_NAME (+7 more)

### Community 74 - "mcp-server: format-site.ts / cancel.ts"

Cohesion: 0.17
Nodes (23): describeProgress(), plural(), BAND_TEXT, describeAlreadyOver(), describeCancel(), describeClosedOrphan(), describeDiscovery(), describeEstimate() (+15 more)

### Community 75 - "ai-provider: fixture-file.ts / record.ts"

Cohesion: 0.17
Nodes (16): asRecord(), broken(), fixtureExists(), fixturePath(), ifThere(), MODELS, parseFixture(), parseStep() (+8 more)

### Community 76 - "web-server: api.ts / api.test.ts"

Cohesion: 0.16
Nodes (14): put(), startRun(), body, ApiHarness, asJson(), fakeHandle(), FINGERPRINT, json() (+6 more)

### Community 77 - "exporters: report-view/test/support/fix / exporters/test/support/fixtu"

Cohesion: 0.14
Nodes (10): ReportFinding, reportPageSchema, Entry, FindingOptions, PAGE_URL, Candidate, FindingOptions, PAGE_URL (+2 more)

### Community 78 - "kernel: finding-state.ts / load-report.ts"

Cohesion: 0.16
Nodes (16): Annotator, LoginSession, FindingStateDeps, renumberAndRedraw(), setFindingState(), DEFAULT_HISTORY_LIMIT, loadHistory(), keptFindings() (+8 more)

### Community 79 - "analyzer-rules: evidence.ts / dataOf()"

Cohesion: 0.15
Nodes (22): allowedAttrData, attributeNotAllowed(), contrast(), contrastData, dataOf(), decimal(), Extractor, EXTRACTORS (+14 more)

### Community 80 - "exporters: exporters/package.json / @flawdot/storage"

Cohesion: 0.10
Nodes (22): @flawdot/storage@workspace:_, dependencies, @flawdot/core-model@workspace:_, @flawdot/report-view@workspace:_, playwright-core@1.65.1, devDependencies, @flawdot/storage@workspace:_, markdown-it@14.3.4 (+14 more)

### Community 81 - "mcp-server: mcp-server/package.json / @modelcontextprotocol/client"

Cohesion: 0.11
Nodes (22): @modelcontextprotocol/client@2.4.0, dependencies, @flawdot/core-model@workspace:_, @flawdot/kernel@workspace:_, @modelcontextprotocol/server@2.4.0, zod@4.6.7, devDependencies, @flawdot/test-support@workspace:* (+14 more)

### Community 82 - "kernel: vitest / facade.test.ts"

Cohesion: 0.09
Nodes (6): page, ADR-0002, started(), opts, result, vitest

### Community 83 - "web-ui: Report.tsx / Report()"

Cohesion: 0.10
Nodes (11): COMPARISONS, FORMATS, isOf(), messageOf(), pagesOf(), PILLS, REASONS, Report() (+3 more)

### Community 84 - "report-view: @flawdot/report-view / renderMarksSvg / renderMarks"

Cohesion: 0.10
Nodes (22): @flawdot/annotation/browser entry, Atkinson Bold glyph outlines (no font, no text), layoutMarks (45/90 degree arrow placement), Annotation legend placement, renderMarksSvg / renderMarksBody, createMarkdownExporter, createPdfExporter, createPngExporter (+14 more)

### Community 85 - "web-ui: createRoutes() / new-analysis.test.tsx"

Cohesion: 0.12
Nodes (15): Discovery, DiscoveryProgress, DiscoveryRequest, createRoutes(), NotFound(), DISCOVERY, search(), fakeApi() (+7 more)

### Community 86 - "web-ui: routes.tsx / react-router"

Cohesion: 0.13
Nodes (18): dependencies, react@19.3.1, react-router@8.5.5, DATE, hostOf(), Icon(), Layout(), LayoutData (+10 more)

### Community 87 - "analyzer-ai: analyzers.ts / analyzer-ai/src/index.ts"

Cohesion: 0.20
Nodes (14): aiAnalyzers, conversionAnalyzer, packById(), uiVisualAnalyzer, uxUsabilityAnalyzer, GENERATED_PACKS, GeneratedPack, PromptPack (+6 more)

### Community 88 - "capture: login.browser.test.ts / login-storage.browser.test.t"

Cohesion: 0.12
Nodes (8): cookie(), harness, stateOf(), database, harness, LOGIN_SET_PATH, PRIVATE_PATH, SESSION_SENTINEL

### Community 89 - "capture: set-of-marks.ts / set-of-marks-cut.test.ts"

Cohesion: 0.16
Nodes (14): byDocument(), byPriority(), byReadingOrder(), cleanName(), hasUsableBox(), isUsable(), KIND_PRIORITY, numberElements() (+6 more)

### Community 90 - "report-view: report-view/package.json / react-dom"

Cohesion: 0.10
Nodes (19): dependencies, @flawdot/annotation@workspace:_, @flawdot/core-model@workspace:_, react@19.3.1, react-dom@19.3.1, exports, ./labels, ./model (+11 more)

### Community 91 - "core-model: record-fixtures.record.ts / runIdSchema"

Cohesion: 0.14
Nodes (11): createIdGenerator(), systemClock, timePart(), runSummarySchema, findingIdSchema, projectIdSchema, runIdSchema, plan (+3 more)

### Community 92 - "core-model: ai-request.ts / ai-request.test.ts"

Cohesion: 0.12
Nodes (17): AI_MODEL_LABEL, AiModel, byRank(), Candidate, DroppedFinding, droppedInAnswer(), DroppedReason, normalizeRuleKey() (+9 more)

### Community 93 - "core-model: analysis.ts / core-model/src/report.ts"

Cohesion: 0.12
Nodes (18): count, pageTemplate(), SetFindingStateInput, setFindingStateInputSchema, aiModeSchema, categorySchema, pageTargetSchema, severitySchema (+10 more)

### Community 94 - "kernel: ai-session.ts / ai-session.limits.test.ts"

Cohesion: 0.12
Nodes (11): AI_CLOSED_MESSAGE, AI_MAX_CONCURRENT, AI_MAX_TASKS_PER_PAGE, AI_MAX_TASKS_PER_RUN, AiSession, AiVerdict, createAiSession(), DEFAULT_AI_CAPS (+3 more)

### Community 95 - "web-ui: api-client.ts / ApiError"

Cohesion: 0.12
Nodes (12): ApiClientOptions, ApiError, CODES, createApiClient(), call(), discoveryProgressSchema, discoverySchema, errorBodySchema (+4 more)

### Community 96 - "analyzer-rules: axe-results.ts / parseAxeResults()"

Cohesion: 0.18
Nodes (17): checkSchema, checksOf(), impactSchema, isRecord(), needsReviewOf(), nodeOf(), parseAxeResults(), ParsedCheck (+9 more)

### Community 97 - "core-model: core-model/src/errors.ts / schemas.ts"

Cohesion: 0.13
Nodes (15): FlawDotErrorCode, flawDotErrorCodeSchema, FlawDotErrorOptions, RETRYABLE_BY_DEFAULT, principleSchema, clip(), ParseOptions, AI_ANSWER_MAX_FINDINGS (+7 more)

### Community 98 - "web-server: api/files.ts / deps.ts"

Cohesion: 0.12
Nodes (9): ApiDeps, ApiFlawDot, ApiKeyPort, baseName(), exportedFile(), ExportedFileInfo, notFound(), SERVED (+1 more)

### Community 99 - "web-server: app.ts / security.test.ts"

Cohesion: 0.18
Nodes (9): MAX_BODY_BYTES, cookieOnly, Harness, makeHarness(), ORIGIN, PAGE_SECRET, PORT, testApi() (+1 more)

### Community 100 - "scripts: check-task.mjs / bail()"

Cohesion: 0.12
Nodes (12): bail(), defaultPhases(), limits, limitsFile, onCi, phasesFile, pnpm(), readJson() (+4 more)

### Community 101 - "analyzer-ai: src/pack.ts / build-requests.ts"

Cohesion: 0.20
Nodes (14): buildRequests(), planTiles(), requestIdFor(), TilePlan, LANGUAGE_NAMES, promptVersion(), renderInstructions(), pack (+6 more)

### Community 102 - "annotation: ReportLanguage / legend.ts"

Cohesion: 0.20
Nodes (10): charactersOf(), glyphOf(), layoutNumeral(), layoutText(), PlacedGlyph, PlacedText, LegendOptions, measureLegend() (+2 more)

### Community 103 - "annotation: svg.ts / renderMarksBody()"

Cohesion: 0.24
Nodes (17): Annotation, PlacedLegend, arrow(), bracketPath(), brackets(), disc(), inkLine(), legendOf() (+9 more)

### Community 104 - "web-server: web-server/package.json / @flawdot/kernel"

Cohesion: 0.12
Nodes (18): @flawdot/kernel@workspace:_, @flawdot/kernel, dependencies, @flawdot/core-model@workspace:_, @flawdot/kernel@workspace:*, hono@4.13.27, @hono/node-server@2.1.13, zod@4.6.7 (+10 more)

### Community 105 - "discovery: fetch-http.test.ts / fetch-http-gzip.test.ts"

Cohesion: 0.18
Nodes (11): answering(), open, serve(), open, serve(), listenOnSafePort(), UNSAFE_PORTS, closedOrigin() (+3 more)

### Community 106 - "analyzer-ai: analyzer-ai/package.json / devDependencies"

Cohesion: 0.13
Nodes (17): dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/ai-provider@workspace:_, @flawdot/test-support@workspace:*, @types/node@24.19.2, exports, @flawdot/core-model (+9 more)

### Community 107 - "capture: capture/package.json / playwright-core"

Cohesion: 0.13
Nodes (17): dependencies, @flawdot/core-model@workspace:*, playwright-core@1.65.1, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, playwright-core (+9 more)

### Community 108 - "cli: discovery-store.ts / discovery-store.test.ts"

Cohesion: 0.16
Nodes (12): createDiscoveryStore(), DISCOVERY_MAX_AGE_MS, DISCOVERY_MAX_BYTES, DISCOVERY_MAX_PAGES, DiscoveryStoreOptions, nameOf(), folders, PAGES (+4 more)

### Community 109 - "tsconfig.base.json: compilerOptions / tsconfig.base.json"

Cohesion: 0.11
Nodes (17): compilerOptions, composite, declaration, exactOptionalPropertyTypes, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 110 - "analyzer-rules: analyzer-rules/test/support/ / test-support/test/listen.tes"

Cohesion: 0.15
Nodes (9): FixtureServer, ROOT, startFixtureServer(), listenOnSafePort(), UNSAFE_PORTS, isUnsafePort(), listenOnSafePort(), UNSAFE_PORTS (+1 more)

### Community 111 - "annotation: annotator.ts / theme.ts"

Cohesion: 0.22
Nodes (8): SharpAnnotatorDeps, ShrinkLimits, shrinkPng(), ShrunkPng, DEFAULT_THEME, MarkTheme, sharp@0.35.5, sharp

### Community 112 - "capture: capture-marked.browser.test. / capture-viewports.browser.te"

Cohesion: 0.17
Nodes (9): IHDR, pngSize(), SIGNATURE, harness, sizeOf(), harness, SIGNATURE, colorName() (+1 more)

### Community 113 - "web-ui: NewAnalysis.tsx / NewAnalysis()"

Cohesion: 0.18
Nodes (14): RunPlan, captureCount(), costText(), MODEL_OF_TIER, addressIn(), messageOf(), NewAnalysis(), find() (+6 more)

### Community 114 - "ai-provider: provider-fulfiller.ts / run-record.ts"

Cohesion: 0.16
Nodes (9): checked(), createProviderFulfiller(), NEVER_RETRIED, ProviderFulfillerOptions, RecordResult, dollars(), RecordOutcome, RecordRun (+1 more)

### Community 115 - "analyzer-ai: FindingDraft / create-ai-analyzer.ts"

Cohesion: 0.23
Nodes (9): createAiAnalyzer(), ADR-0001, identityOf(), mergeTileDrafts(), ruleKeySet(), draft(), DraftOptions, testPack (+1 more)

### Community 116 - "analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t"

Cohesion: 0.17
Nodes (12): analyze(), analyzed, harness, RECT_OF, rectsOf(), Analyzed, idleSignal, PROJECT_ID (+4 more)

### Community 117 - "annotation: annotation/package.json / dependencies"

Cohesion: 0.13
Nodes (15): dependencies, @flawdot/core-model@workspace:*, sharp@0.35.5, devDependencies, @types/node@24.19.2, exports, ./browser, sharp (+7 more)

### Community 118 - "web-ui: Settings.tsx / ApiClient"

Cohesion: 0.16
Nodes (8): ApiClient, Status, ConnectClaude(), Phase, NewAnalysisData, CATEGORY_LABEL, Settings(), SettingsLoad

### Community 119 - "ai-provider: fake-provider.ts / fixture-key.ts"

Cohesion: 0.25
Nodes (10): createFakeProvider(), load(), FakeProviderOptions, FakeFixture, FakeStep, canonicalJson(), describeRequest(), FIXTURE_KEY_FIELDS (+2 more)

### Community 120 - "core-model: core-model/src/estimate.ts / estimate.test.ts"

Cohesion: 0.19
Nodes (12): AiTier, count(), ESTIMATE, estimateRun(), RunEstimate, accurate, economy, none (+4 more)

### Community 121 - "scripts: diff-coverage.mjs / addLine()"

Cohesion: 0.13
Nodes (9): baseArg, changed, lcov, lcovPath, MIN, misses, top, tracked (+1 more)

### Community 122 - "ai-provider: ai-provider/package.json / @anthropic-ai/sdk"

Cohesion: 0.15
Nodes (13): dependencies, @anthropic-ai/sdk@1.24.0, @flawdot/core-model@workspace:*, exports, name, private, scripts, record-fixtures (+5 more)

### Community 123 - "core-model: numbering.test.ts / numbering.ts"

Cohesion: 0.21
Nodes (12): MarkId, compare(), compareEntries(), Entry, getOrCreate(), numberFindings(), runId, make() (+4 more)

### Community 124 - "discovery: discovery/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 125 - "web-ui: main.tsx / download-link.test.tsx"

Cohesion: 0.24
Nodes (7): root, router, forgetPageSecret(), pageHeaders(), pageSecret(), takePageSecret(), withPageSecret()

### Community 126 - "test-support: test-support/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 127 - "analyzer-rules: principle.ts / analyzer-rules/src/index.ts"

Cohesion: 0.27
Nodes (9): BEST_PRACTICE_LABEL, byNumber(), criteriaFromTags(), PLAIN_RULE_LABEL, principleFor(), NAMES, WCAG_CRITERIA, WcagCriteriaTable (+1 more)

### Community 128 - "annotation: golden.ts / annotation/test/support/pixe"

Cohesion: 0.22
Nodes (11): CHANNEL_TOLERANCE, compareGolden(), GOLDEN_FOLDER, GoldenResult, MAX_DIFFERING_SHARE, differingShare(), isColor(), pixelAt() (+3 more)

### Community 129 - "capture: frame-geometry.ts / frame-geometry.test.ts"

Cohesion: 0.26
Nodes (9): childRegion(), childScale(), intersects(), overlap(), placeElements(), Point, Region, Scale (+1 more)

### Community 130 - "core-model: core-model/package.json / dependencies"

Cohesion: 0.18
Nodes (12): dependencies, tldts@7.6.6, zod@4.6.7, exports, tldts, zod, name, private (+4 more)

### Community 131 - "mcp-server: RunRegistry / RunHandle"

Cohesion: 0.15
Nodes (3): RunHandle, RunRegistry, TrackedRun

### Community 132 - ".oxlintrc.json: .oxlintrc.json / rules"

Cohesion: 0.17
Nodes (11): categories, correctness, ignorePatterns, options, typeAware, overrides, plugins, rules (+3 more)

### Community 133 - "analyzer-ai: conversion prompt pack v3 / ux-usability prompt pack v4"

Cohesion: 0.20
Nodes (11): applicable:false for pages without an action, conversion prompt pack v3, conversion rule keys (12), conversion Security section, ui-visual prompt pack v4, ui-visual rule keys (15), ui-visual Security section, Nielsen heuristics basis (+3 more)

### Community 134 - "capture: src/measure-path.ts / boxOfPath()"

Cohesion: 0.33
Nodes (9): ElementRect, findElement(), rectOf(), boxOfPath(), isNumber(), isPath(), isSelector(), readRect() (+1 more)

### Community 135 - "core-model: src/settings.ts / settings.test.ts"

Cohesion: 0.21
Nodes (9): aiTierSchema, reportLanguageSchema, categoryWeightsSchema, CaptureLimits, captureLimitsSchema, DEFAULT_SETTINGS, SettingsPatch, settingsPatchSchema (+1 more)

### Community 136 - "core-model: sha256.ts / sha256Hex()"

Cohesion: 0.27
Nodes (9): at(), fractionalBits(), INITIAL_HASH, padded(), PRIMES, rotateRight(), ROUND_CONSTANTS, sha256Hex() (+1 more)

### Community 137 - "capture: rendered-support.test.ts / same-origin-route.ts"

Cohesion: 0.27
Nodes (6): isRedirect(), MAX_REDIRECTS, noop(), onOrigin(), parseWeb(), routeWithinOrigin()

### Community 138 - "core-model: events.ts / events.test.ts"

Cohesion: 0.20
Nodes (9): runStatusSchema, flawDotErrorShapeSchema, pageStep, Phase, PHASES, phaseSchema, progressEventSchema, step (+1 more)

### Community 139 - "core-model: marks.ts / marks.test.ts"

Cohesion: 0.27
Nodes (7): BOX_TOLERANCE_PX, contains(), isOnPage(), Marked, markForBox(), pick(), sameBox()

### Community 140 - "web-server: web-server/test/listen.test. / ref_node_http"

Cohesion: 0.22
Nodes (6): createWebServer(), newToken(), WebServer, blockers, running, start()

### Community 141 - "analyzer-rules: severity.ts / severity.test.ts"

Cohesion: 0.33
Nodes (8): AxeImpact, BEST_PRACTICE_TAG, SEVERITY_OF_IMPACT, SEVERITY_OF_RULE, SeverityInput, severityOf(), of(), severityOf()

### Community 142 - "capture: RawElement / collect.ts"

Cohesion: 0.24
Nodes (9): FramesRead, TopRead, Walk, CollectResult, RawFrames, RawPage, RawElement, RawFrame (+1 more)

### Community 143 - "kernel: report-groups.ts / CATEGORIES"

Cohesion: 0.29
Nodes (9): CATEGORIES, SEVERITIES, RuleGroup, SuggestionList, AI_SHOWN_PER_CATEGORY, byNumber(), groupByRule(), severityRank() (+1 more)

### Community 144 - "core-model: element-path.ts / parseSelectorPath()"

Cohesion: 0.40
Nodes (8): formatSelectorPath(), mapSelectorPath(), parseSelectorPath(), PieceRole, SELECTOR_FRAME_SEPARATOR, SELECTOR_PATH_STEPS_MAX, SELECTOR_SHADOW_SEPARATOR, split()

### Community 145 - "report-view: compilerOptions / report-view/tsconfig.json"

Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, outDir, rootDir, types, extends, include (+1 more)

### Community 146 - "web-ui: compilerOptions / web-ui/tsconfig.json"

Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, outDir, rootDir, types, extends, include (+1 more)

### Community 147 - "scripts: bench-gate.mjs / bail()"

Cohesion: 0.22
Nodes (7): bail(), ids, limits, limitsFile, readJson(), resultsFolder, rows

### Community 148 - "scripts: floor-guard.mjs / scan()"

Cohesion: 0.27
Nodes (9): APPROVED_OSV_CONFIG, argBase, bail(), findings, flag(), git(), scan(), top (+1 more)

### Community 149 - "ai-provider: ai-provider/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 150 - "analyzer-ai: analyzer-ai/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 151 - "analyzer-rules: analyzer-rules/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 152 - "annotation: annotation/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 153 - "capture: capture/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 155 - "discovery: discovery/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 156 - "mcp-server: mcp-server/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 157 - "report-view: generate-print-assets.mjs / fonts"

Cohesion: 0.25
Nodes (8): body, css, EXPECTED_SHA256, fonts, fontsource, header, OUTPUT, unicodeRange()

### Community 158 - "test-support: test-support/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 159 - "core-model: plugins.ts / SkippedPage"

Cohesion: 0.25
Nodes (7): ADR-0001, CostEstimate, DiscoverProgress, ExportedFile, ExportOptions, ExportResult, SkippedPage

### Community 160 - "exporters: exporters/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 161 - "kernel: kernel/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 162 - "storage: storage/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 163 - "web-server: web-server/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 164 - "pnpm-workspace.yaml: pnpm-workspace.yaml / overrides"

Cohesion: 0.25
Nodes (7): blockExoticSubdeps, minimumReleaseAge, minimumReleaseAgeExclude, overrides, cross-spawn, packages, trustPolicy

### Community 166 - "core-model: @flawdot/core-model README / parseOrThrow and strict Zod "

Cohesion: 0.29
Nodes (6): @flawdot/core-model README, Finding fingerprint (template based), numberFindings and markForBox, Ports and plugin interfaces, Score formula 100*e^(-penalty/40), toDrafts (AI response to finding drafts)

### Community 167 - "core-model: core-model/tsconfig.json / compilerOptions"

Cohesion: 0.29
Nodes (6): compilerOptions, outDir, rootDir, extends, include, ../../tsconfig.base.json

### Community 168 - "capture: marked.test.ts / pngBytes()"

Cohesion: 0.47
Nodes (5): element(), fakePage(), input(), Script, pngBytes()

### Community 169 - "cli: scripts / build"

Cohesion: 0.33
Nodes (6): scripts, build, e2e:ui, record-fixtures, test, test:dist

### Community 170 - "storage: sqlite.boundary.test.ts / files()"

Cohesion: 0.40
Nodes (5): allowed(), files(), mine(), packages, root

### Community 172 - "README.md: Code map (assets/code-map.sv / FlawDot (README overview)"

Cohesion: 0.33
Nodes (6): Code map (assets/code-map.svg), FlawDot (README overview), assets/graph-report.md, graphify code-map tool, PolyForm Noncommercial License 1.0.0, Planned approach (Playwright, axe-core, Claude vision BYOK)

### Community 173 - "ai-provider: @flawdot/ai-provider package / Fixture files (answer, error"

Cohesion: 0.40
Nodes (5): Fixture files (answer, error, sequence), Rules every fulfiller follows (no retry on AI_AUTH etc.), N1 no-network test and A1 import boundary, @flawdot/ai-provider package, Fixture recorder in packages/cli/record

### Community 174 - "cli: ../../tsconfig.base.json / cli/tsconfig.json"

Cohesion: 0.40
Nodes (4): extends, include, references, ../../tsconfig.base.json

### Community 175 - "cli: compilerOptions / outDir"

Cohesion: 0.40
Nodes (5): compilerOptions, outDir, resolveJsonModule, rootDir, types

### Community 176 - "storage: sqlite.hold-lock.mjs / { DatabaseSync }"

Cohesion: 0.40
Nodes (3): { DatabaseSync }, db, [file, begin, holdMs, sql]

### Community 177 - "web-server: @flawdot/web-server package / createWebServer / createWebA"

Cohesion: 0.40
Nodes (5): createWebServer / createWebApp, Middleware table (headers, Host, token, Origin, size), @flawdot/web-server package, Safe static file serving, Abuse tests (security, static, listen)

### Community 178 - "analyzer-ai: @flawdot/analyzer-ai / createAiAnalyzer factory and"

Cohesion: 0.50
Nodes (4): @flawdot/analyzer-ai, createAiAnalyzer factory and aiAnalyzers, mergeTileDrafts (two tiles, one problem), Prompt packs (md + generated ts, version rules)

### Community 181 - "test-support: @flawdot/test-support / Contract suites runXContract"

Cohesion: 0.67
Nodes (3): Contract suites runXContract(factory), Proof a suite bites (44 rules broken, 44 killed), @flawdot/test-support

## Ambiguous Edges - Review These

- `createSecretStore (keyring or file)` → `@flawdot/mcp-server` [AMBIGUOUS]
  packages/storage/README.md · relation: conceptually_related_to

## Knowledge Gaps

- **69 isolated node(s):** `ADR-0001`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` (+64 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1637 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `kernel: vitest / facade.test.ts` to `capture: capture/test/support/fakes.t / capture/test/support/fixture`, `exporters: ReportData / markdown.test.ts`, `capture: ref_node_path / ref_node_os`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `report-view: print-render.test.tsx / render.tsx`, `discovery: find-pages.ts / AbortSignalLike`, `storage: ref_node_fs / secrets.support.ts`, `kernel: makeKernel() / makePlan()`, `capture: capture.ts / ref_playwright_core`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `mcp-server: connect.ts / connect()`, `capture: capture/src/index.ts / capture/src/login.ts`, `cli: compose-core.ts / compose-core-storage.test.ts`, `cli: e2e-ui/harness.ts / compose-web.ts`, `storage: db.ts / sqlite/storage.ts`, `capture: FlawDotError / originOf()`, `kernel: src/fixtures.ts / runId()`, `mcp-server: result.ts / mcp-server/src/server.ts`, `report-view: labels/index.ts / FindingList.tsx`, `kernel: steps.ts / task.ts`, `kernel: run.ts / retry.ts`, `mcp-server: mcp-server/test/progress.tes / login-wait.test.ts`, `mcp-server: tool.ts / next.ts`, `test-support: test-support/src/index.ts / src/harness.ts`, `core-model: domain.ts / contracts.test.ts`, `web-ui: running.test.tsx / Running.tsx`, `discovery: markup.ts / scanTags()`, `mcp-server: discoveries.ts / mcp-server/test/discover.tes`, `report-view: browser.ts / finding-list.test.tsx`, `mcp-server: core-model/src/index.ts / mcp-server/src/format.ts`, `discovery: skeleton.ts / templates.ts`, `report-view: PrintSection.tsx / slices.ts`, `annotation: layout.ts / layout.test.ts`, `discovery: find-pages-more-links.test.t / inspect-rendered.test.ts`, `exporters: markdown-render.ts / model/index.ts`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `core-model: finding.ts / finding.test.ts`, `analyzer-rules: adapter.ts / analyzer.ts`, `ai-provider: ai-provider/test/record.test / ai-provider/test/no-network.`, `analyzer-rules: catalog.ts / default-catalog.test.ts`, `capture: stabilize.ts / stabilize.test.ts`, `kernel: kernel/src/report.ts / Finding`, `discovery: src/discover.ts / rendered.ts`, `package.json: package.json / scripts`, `storage: restrict.ts / Restrict`, `annotation: annotator.test.ts / golden.test.ts`, `kernel: kernel/test/support/fakes.ts / flawdot.test.ts`, `analyzer-ai: ai-analysis.test.ts / ai-analysis.ts`, `storage: sqlite.support.ts / sqlite.private.test.ts`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `cli: run-mcp.test.ts / support/io.ts`, `capture: navigation.ts / checkArrival()`, `ai-provider: sampleAiRequest() / helpers.ts`, `capture: frames.ts / frames.test.ts`, `web-ui: report.test.tsx / app.test.tsx`, `analyzer-ai: parse-pack.ts / parsePackMarkdown()`, `capture: raw.ts / SELECTOR_MAX`, `kernel: ai-limits.test.ts / parseAiResponse()`, `core-model: scoring.ts / scoring.test.ts`, `ai-provider: abort.ts / mcp-fulfiller.ts`, `ai-provider: fixture-file.ts / record.ts`, `web-server: api.ts / api.test.ts`, `web-ui: createRoutes() / new-analysis.test.tsx`, `analyzer-ai: analyzers.ts / analyzer-ai/src/index.ts`, `capture: login.browser.test.ts / login-storage.browser.test.t`, `capture: set-of-marks.ts / set-of-marks-cut.test.ts`, `core-model: record-fixtures.record.ts / runIdSchema`, `core-model: ai-request.ts / ai-request.test.ts`, `core-model: analysis.ts / core-model/src/report.ts`, `kernel: ai-session.ts / ai-session.limits.test.ts`, `web-ui: api-client.ts / ApiError`, `analyzer-rules: axe-results.ts / parseAxeResults()`, `web-server: app.ts / security.test.ts`, `analyzer-ai: src/pack.ts / build-requests.ts`, `annotation: ReportLanguage / legend.ts`, `annotation: svg.ts / renderMarksBody()`, `discovery: fetch-http.test.ts / fetch-http-gzip.test.ts`, `cli: discovery-store.ts / discovery-store.test.ts`, `analyzer-rules: analyzer-rules/test/support/ / test-support/test/listen.tes`, `annotation: annotator.ts / theme.ts`, `capture: capture-marked.browser.test. / capture-viewports.browser.te`, `analyzer-ai: FindingDraft / create-ai-analyzer.ts`, `analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t`, `ai-provider: fake-provider.ts / fixture-key.ts`, `core-model: core-model/src/estimate.ts / estimate.test.ts`, `core-model: numbering.test.ts / numbering.ts`, `web-ui: main.tsx / download-link.test.tsx`, `analyzer-rules: principle.ts / analyzer-rules/src/index.ts`, `capture: frame-geometry.ts / frame-geometry.test.ts`, `capture: src/measure-path.ts / boxOfPath()`, `core-model: src/settings.ts / settings.test.ts`, `core-model: sha256.ts / sha256Hex()`, `capture: rendered-support.test.ts / same-origin-route.ts`, `core-model: events.ts / events.test.ts`, `core-model: marks.ts / marks.test.ts`, `web-server: web-server/test/listen.test. / ref_node_http`, `analyzer-rules: severity.ts / severity.test.ts`, `core-model: element-path.ts / parseSelectorPath()`, `core-model: packages_core_model_src_inde / schemas.test.ts`, `capture: marked.test.ts / pngBytes()`, `storage: sqlite.boundary.test.ts / files()`, `core-model: core-model/test/tiles.test.t / at()`, `discovery: same-origin.test.ts / reply()`?**
  _High betweenness centrality (0.223) - this node is a cross-community bridge._
- **What connects `ADR-0001`, `../../tsconfig.base.json`, `../../tsconfig.base.json` to the rest of the system?**
  _69 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `capture: capture/test/support/fakes.t / capture/test/support/fixture` be split into smaller, more focused modules?**
  _Cohesion score 0.053305879661404716 - nodes in this community are weakly interconnected._
- **Why does `FlawDotError` connect `capture: FlawDotError / originOf()` to `capture: capture/test/support/fakes.t / capture/test/support/fixture`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `discovery: find-pages.ts / AbortSignalLike`, `capture: src/measure-path.ts / boxOfPath()`, `kernel: makeKernel() / makePlan()`, `capture: capture.ts / ref_playwright_core`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `mcp-server: connect.ts / connect()`, `capture: capture/src/index.ts / capture/src/login.ts`, `cli: compose-core.ts / compose-core-storage.test.ts`, `storage: ref_node_fs / secrets.support.ts`, `storage: db.ts / sqlite/storage.ts`, `kernel: src/fixtures.ts / runId()`, `core-model: core-model/src/ports.ts / RunId`, `storage: storage/src/index.ts / create.ts`, `mcp-server: result.ts / mcp-server/src/server.ts`, `kernel: steps.ts / task.ts`, `kernel: run.ts / retry.ts`, `mcp-server: mcp-server/test/progress.tes / login-wait.test.ts`, `mcp-server: tool.ts / next.ts`, `test-support: test-support/src/index.ts / src/harness.ts`, `mcp-server: discoveries.ts / mcp-server/test/discover.tes`, `mcp-server: core-model/src/index.ts / mcp-server/src/format.ts`, `discovery: find-pages-more-links.test.t / inspect-rendered.test.ts`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `core-model: finding.ts / finding.test.ts`, `analyzer-rules: adapter.ts / analyzer.ts`, `analyzer-rules: catalog.ts / default-catalog.test.ts`, `capture: stabilize.ts / stabilize.test.ts`, `discovery: src/discover.ts / rendered.ts`, `core-model: core-model/test/tiles.test.t / at()`, `storage: restrict.ts / Restrict`, `annotation: annotator.test.ts / golden.test.ts`, `analyzer-ai: ai-analysis.test.ts / ai-analysis.ts`, `storage: sqlite.support.ts / sqlite.private.test.ts`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `ai-provider: sampleAiRequest() / helpers.ts`, `capture: frames.ts / frames.test.ts`, `capture: raw.ts / SELECTOR_MAX`, `kernel: ai-limits.test.ts / parseAiResponse()`, `core-model: scoring.ts / scoring.test.ts`, `ai-provider: abort.ts / mcp-fulfiller.ts`, `kernel: finding-state.ts / load-report.ts`, `kernel: vitest / facade.test.ts`, `analyzer-ai: analyzers.ts / analyzer-ai/src/index.ts`, `core-model: analysis.ts / core-model/src/report.ts`, `kernel: ai-session.ts / ai-session.limits.test.ts`, `analyzer-rules: axe-results.ts / parseAxeResults()`, `core-model: core-model/src/errors.ts / schemas.ts`, `analyzer-ai: src/pack.ts / build-requests.ts`, `annotation: ReportLanguage / legend.ts`, `annotation: annotator.ts / theme.ts`, `capture: capture-marked.browser.test. / capture-viewports.browser.te`, `ai-provider: fake-provider.ts / fixture-key.ts`, `core-model: core-model/src/estimate.ts / estimate.test.ts`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Should `exporters: ReportData / markdown.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06553041434028799 - nodes in this community are weakly interconnected._
- **Why does `@axe-core/playwright` connect `analyzer-rules: analyzer-rules/package.json / axe-core` to `cli: cli/package.json / devDependencies`, `cli: e2e-ui/harness.ts / compose-web.ts`, `analyzer-rules: catalog.ts / default-catalog.test.ts`?**
  _High betweenness centrality (0.011) - this node is a cross-community bridge._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `createSecretStore (keyring or file)` and `@flawdot/mcp-server`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
