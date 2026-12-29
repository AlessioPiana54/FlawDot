# Graph Report - FlawDot (2026-12-29)

## Corpus Check

- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 4697 nodes · 13466 edges · 179 communities (173 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 182 edges (avg confidence: 0.85)

## Community Hubs (Navigation)

- exporters: ReportData / markdown.test.ts
- storage: create.ts / secrets.support.ts
- report-view: report-view/test/support/fix / print-render.test.tsx
- discovery: find-pages.test.ts / find-pages-rendered.test.ts
- storage: ref_node_fs / ref_node_path
- storage: FlawDotError / db.ts
- discovery: find-pages.ts / AbortSignalLike
- report-view: labels/index.ts / PrintSection.tsx
- mcp-server: result.ts / tool.ts
- report-view: markdown-render.ts / model/index.ts
- mcp-server: connect.ts / connect()
- cli: compose-core.ts / compose-core-storage.test.ts
- kernel: flawdot.ts / kernel/src/index.ts
- kernel: @flawdot/core-model / @types/node
- capture: capture.ts / createUrlCapture()
- test-support: test-support/src/index.ts / src/harness.ts
- kernel: src/fixtures.ts / Finding
- mcp-server: mcp-server/src/format.ts / plain
- capture: frames.ts / frames.test.ts
- kernel: makeKernel() / makePlan()
- storage: src/artifact-store.ts / createDirectoryArtifactStore
- capture: @flawdot/capture / @flawdot/storage
- capture: capture/test/support/fakes.t / capture-kit.ts
- core-model: core-model/src/ports.ts / ProjectId
- discovery: markup.ts / scanTags()
- mcp-server: core-model/src/index.ts / discoveries.ts
- web-server: routes.ts / api/files.ts
- report-view: report-view/package.json / devDependencies
- mcp-server: mcp-server/package.json / web-server/package.json
- storage: artifact-store.encrypted.tes / artifact-store.project-ids.t
- storage: storage/src/index.ts / restrict.ts
- kernel: run.ts / retry.ts
- discovery: skeleton.ts / templates.ts
- cli: cli/package.json / devDependencies
- annotation: layout.ts / layout.test.ts
- capture: capture/test/support/harness / DEFAULT_VIEWPORTS
- discovery: find-pages-more-links.test.t / inspect-rendered.test.ts
- mcp-server: mcp-server/test/progress.tes / login-wait.test.ts
- kernel: plugins.ts / isFlawDotError()
- ai-provider: ai-provider/src/index.ts / claude.ts
- web-ui: running.test.tsx / Running.tsx
- web-server: web-server/src/index.ts / web-server/src/server.ts
- core-model: finding.ts / finding.test.ts
- kernel: kernel/src/report.ts / kernel/test/report.test.ts
- cli: compose-web.ts / web.test.ts
- capture: src/rendered-links.ts / open-menus.ts
- core-model: scoring.ts / scoring.test.ts
- kernel: steps.ts / task.ts
- analyzer-rules: adapter.ts / analyzer.ts
- .github: security.yml / steps
- ai-provider: sampleAiRequest() / helpers.ts
- report-view: slices.ts / print-assets.test.ts
- ai-provider: ai-provider/test/record.test / ai-provider/test/no-network.
- ai-provider: fixture-file.ts / fake-provider.ts
- analyzer-rules: axe-results.ts / adapter-language.test.ts
- analyzer-rules: ReportLanguage / catalog.ts
- capture: stabilize.ts / stabilize.test.ts
- kernel: kernel/test/support/fakes.ts / flawdot.test.ts
- discovery: src/discover.ts / rendered.ts
- .github: steps / check
- annotation: annotator.test.ts / golden.test.ts
- package.json: package.json / scripts
- capture: capture/src/index.ts / capture/src/login.ts
- kernel: ai-limits.test.ts / cancel-run.test.ts
- core-model: contracts.test.ts / test/fixtures.ts
- web-ui: web-ui/test/support/fixtures / report.test.tsx
- annotation: svg.ts / legend.ts
- core-model: session.ts / SessionState
- cli: main.ts / run-web.ts
- mcp-server: support/report.ts / set-finding-state.test.ts
- web-ui: api-client.ts / main.tsx
- ai-provider: parseAiResponse() / provider-fulfiller.ts
- storage: extract-glyphs.mjs / secret-store.child.mjs
- capture: originOf() / navigation-errors.ts
- capture: navigation.ts / checkArrival()
- capture: raw.ts / SELECTOR_MAX
- web-ui: NewAnalysis.tsx / new-analysis.test.tsx
- core-model: domain.ts / domain.test.ts
- web-ui: web-ui/package.json / react-dom
- core-model: core-model/src/errors.ts / schemas.ts
- web-ui: routes.tsx / createRoutes()
- mcp-server: request-queue.ts / mcp-server/src/ports.ts
- capture: capture/test/support/fixture / capture-navigation.browser.t
- analyzer-rules: analyzer-rules/package.json / dependencies
- analyzer-ai: parse-pack.ts / parsePackMarkdown()
- analyzer-rules: evidence.ts / dataOf()
- capture: set-of-marks.ts / set-of-marks-cut.test.ts
- mcp-server: format-site.ts / cancel.ts
- report-view: @flawdot/report-view / renderMarksSvg / renderMarks
- capture: capture/package.json / playwright-core
- cli: run-mcp.test.ts / support/io.ts
- core-model: analysis.ts / history-contracts.test.ts
- web-server: api.ts / packages_core_model_src_inde
- analyzer-rules: ref_node_http / analyzer-rules/test/support/
- capture: login.browser.test.ts / login-storage.browser.test.t
- cli: e2e-ui/harness.ts / flow.e2e.ts
- core-model: core-model/src/report.ts / record-fixtures.record.ts
- core-model: ai-request.ts / ai-request.test.ts
- web-ui: Report.tsx / Report()
- analyzer-ai: src/pack.ts / build-requests.ts
- kernel: src/runs.ts / AnalysisPlan
- scripts: check-task.mjs / bail()
- analyzer-rules: adapter.test.ts / analyzer.test.ts
- kernel: finding-state.ts / Run
- discovery: fetch-http.test.ts / fetch-http-gzip.test.ts
- web-server: app.ts / security.test.ts
- analyzer-ai: analyzer-ai/package.json / devDependencies
- tsconfig.base.json: compilerOptions / tsconfig.base.json
- analyzer-ai: run-analyzer.ts / analyzer-ai/test/no-network.
- exporters: exporters/package.json / @flawdot/storage
- kernel: vitest / kept-findings.test.ts
- analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t
- annotation: annotation/package.json / dependencies
- annotation: annotator.ts / theme.ts
- web-ui: Settings.tsx / ApiClient
- capture: ref_playwright_core / marked.test.ts
- core-model: core-model/src/estimate.ts / AiMode
- scripts: diff-coverage.mjs / addLine()
- analyzer-ai: analyzers.ts / Category
- discovery: discovery/package.json / dependencies
- test-support: test-support/package.json / dependencies
- analyzer-ai: create-ai-analyzer.ts / create-ai-analyzer.test.ts
- analyzer-rules: principle.ts / analyzer-rules/src/index.ts
- annotation: golden.ts / annotation/test/support/pixe
- core-model: core-model/package.json / dependencies
- .oxlintrc.json: .oxlintrc.json / rules
- analyzer-ai: conversion prompt pack v3 / ux-usability prompt pack v4
- capture: src/measure-path.ts / boxOfPath()
- core-model: sha256.ts / sha256Hex()
- core-model: marks.ts / marks.test.ts
- cli: dependencies / @anthropic-ai/sdk
- analyzer-ai: pack-sync.test.ts / pack-version.test.ts
- analyzer-rules: severity.ts / severity.test.ts
- core-model: events.ts / events.test.ts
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
- core-model: ids.ts / numbering.ts
- discovery: discovery/tsconfig.json / compilerOptions
- mcp-server: request-queue.test.ts / answer()
- mcp-server: mcp-server/tsconfig.json / compilerOptions
- report-view: generate-print-assets.mjs / fonts
- test-support: test-support/tsconfig.json / compilerOptions
- web-ui: History.tsx / packages_core_model_src_inde
- exporters: exporters/tsconfig.json / compilerOptions
- kernel: kernel/tsconfig.json / compilerOptions
- storage: storage/tsconfig.json / compilerOptions
- web-server: web-server/tsconfig.json / compilerOptions
- pnpm-workspace.yaml: pnpm-workspace.yaml / overrides
- analyzer-rules: analyzer-rules/src/text.ts / sanitizeText()
- core-model: @flawdot/core-model README / parseOrThrow and strict Zod
- kernel: report-groups.ts / groupByRule()
- core-model: core-model/tsconfig.json / compilerOptions
- kernel: kernel/src/pool.ts / kernel/test/pool.test.ts
- cli: scripts / build
- storage: memory/settings.ts / Settings
- mcp-server: RunRegistry / .cancel()
- report-view: styles.test.ts / luminance()
- ai-provider: @flawdot/ai-provider package / Fixture files (answer, error
- annotation: svg.test.ts / renderMarksSvg()
- cli: ../../tsconfig.base.json / cli/tsconfig.json
- cli: compilerOptions / outDir
- storage: sqlite.hold-lock.mjs / { DatabaseSync }
- web-server: @flawdot/web-server package / createWebServer / createWebA
- analyzer-ai: @flawdot/analyzer-ai / createAiAnalyzer factory and
- core-model: core-model/test/tiles.test.t / at()
- discovery: same-origin.test.ts / reply()
- test-support: ManualClock / .advance()
- README.md: FlawDot (product) / Code map (graphify dependenc
- test-support: @flawdot/test-support / Contract suites runXContract
- tsconfig.json: tsconfig.json / files

## God Nodes (most connected - your core abstractions)

1. `vitest` - 343 edges
2. `FlawDotError` - 230 edges
3. `originOf()` - 56 edges
4. `AbortSignalLike` - 53 edges
5. `ReportData` - 41 edges
6. `Finding` - 38 edges
7. `RunId` - 37 edges
8. `createUrlCapture()` - 35 edges
9. `connect()` - 34 edges
10. `isFlawDotError()` - 34 edges

## Surprising Connections (you probably didn't know these)

- `FlawDotError` --calls--> `brokenBrowser()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/cli/test/compose-core-storage.test.ts
- `FlawDotError` --calls--> `brokenBrowser()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/cli/test/compose-core.test.ts
- `FlawDotError` --calls--> `checkCase()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/storage/src/artifact-store.ts
- `FlawDotError` --calls--> `checkName()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/storage/src/artifact-store.ts
- `FindingQuery` --references--> `ViewportName` [EXTRACTED]
  packages/mcp-server/src/finding-target.ts → packages/core-model/src/domain.ts

## Import Cycles

- None detected.

## Hyperedges (group relationships)

- **Packages in an analysis run** — packages_kernel_readme_execute_run, packages_capture_readme, packages_analyzer_rules_readme, packages_storage_readme [EXTRACTED 1.00]
- **Sealed secrets and logins storage** — packages_storage_readme_secret_store, packages_storage_readme_key_vault, packages_storage_readme_artifact_store [EXTRACTED 1.00]
- **Three AI analyzer prompt packs sharing one structure** — packages_analyzer_ai_packs_ui_visual_pack, packages_analyzer_ai_packs_ux_usability_pack, packages_analyzer_ai_packs_conversion_pack [EXTRACTED 1.00]
- **Report view components** — packages_report_view_readme_plate, packages_report_view_readme_legend, packages_report_view_readme_findingcard, packages_report_view_readme_findinglist, packages_report_view_readme_scores [EXTRACTED 1.00]
- **Adapters of core-model ports** — packages_capture_readme, packages_storage_readme [INFERRED 0.85]
- **Shared circle drawing across PNG, screen and print** — packages_annotation_readme_rendermarkssvg, packages_report_view_readme_plate, packages_report_view_readme_print [INFERRED 0.85]

## Communities (179 total, 6 thin omitted)

### Community 0 - "exporters: ReportData / markdown.test.ts"

Cohesion: 0.07
Nodes (53): ReportData, ReportPage, RuleGroup, PIXEL, hashOf(), hostSlug(), markdownName(), pdfName() (+45 more)

### Community 1 - "storage: create.ts / secrets.support.ts"

Cohesion: 0.06
Nodes (57): SecretStore, API_KEY_MAX_LENGTH, assertApiKey(), connect(), createSecretStore(), fileFirst(), KeyringModule, loadNativeKeyring() (+49 more)

### Community 2 - "report-view: report-view/test/support/fix / print-render.test.tsx"

Cohesion: 0.05
Nodes (56): labelsFor(), stripForPrint(), stripPage(), escapeHtml(), PrintOptions, renderPrintHtml(), en, ai1 (+48 more)

### Community 3 - "discovery: find-pages.test.ts / find-pages-rendered.test.ts"

Cohesion: 0.07
Nodes (50): FindPagesOptions, accurate, discover(), SITE, at(), drawn(), run(), SHELL (+42 more)

### Community 4 - "storage: ref_node_fs / ref_node_path"

Cohesion: 0.04
Nodes (35): LIMITS, SCRIPT, SCRIPT, node(), Options, quick(), SCRIPT, sleep() (+27 more)

### Community 5 - "storage: FlawDotError / db.ts"

Cohesion: 0.07
Nodes (49): FlawDotError, unreachable(), timeout(), checkStored(), { DatabaseSync: Database }, makePrivate(), openDatabase(), openOnce() (+41 more)

### Community 6 - "discovery: find-pages.ts / AbortSignalLike"

Cohesion: 0.08
Nodes (61): DiscoveryNote, AbortSignalLike, crawl(), CrawlInput, CrawlResult, concatenate(), createFetchHttpClient(), FetchHttpOptions (+53 more)

### Community 7 - "report-view: labels/index.ts / PrintSection.tsx"

Cohesion: 0.08
Nodes (37): badgeOf(), FindingCard(), FindingCardProps, FindingList(), FindingListProps, KEYS_TO_MOVE, FocusStep, moveFocus() (+29 more)

### Community 8 - "mcp-server: result.ts / tool.ts"

Cohesion: 0.09
Nodes (43): singlePagePlan(), httpUrlSchema, VIEWPORT_NAMES, viewportNameSchema, parseOrThrow(), @modelcontextprotocol/server, findProblem(), describeStarted() (+35 more)

### Community 9 - "report-view: markdown-render.ts / model/index.ts"

Cohesion: 0.09
Nodes (39): ReportFinding, appendixLines(), entriesOf(), Entry, entryLines(), pageLines(), pageScores(), renderMarkdown() (+31 more)

### Community 10 - "mcp-server: connect.ts / connect()"

Cohesion: 0.07
Nodes (29): ExporterPlugin, McpServerDeps, start(), LOCAL, SHOP, start(), PROJECT, start() (+21 more)

### Community 11 - "cli: compose-core.ts / compose-core-storage.test.ts"

Cohesion: 0.05
Nodes (24): composeCore(), CoreGraph, CoreOptions, KernelOptions, composeMcp(), McpOptions, MainDeps, describe() (+16 more)

### Community 12 - "kernel: flawdot.ts / kernel/src/index.ts"

Cohesion: 0.06
Nodes (21): AiFulfiller, AI_CLOSED_MESSAGE, AI_MAX_CONCURRENT, AI_MAX_TASKS_PER_PAGE, AI_MAX_TASKS_PER_RUN, AiVerdict, createAiSession(), DEFAULT_AI_CAPS (+13 more)

### Community 13 - "kernel: @flawdot/core-model / @types/node"

Cohesion: 0.05
Nodes (46): devDependencies, @flawdot/test-support@workspace:*, @types/node@24.19.2, exports, name, private, scripts, record-fixtures (+38 more)

### Community 14 - "capture: capture.ts / createUrlCapture()"

Cohesion: 0.07
Nodes (30): CAPTURE_TIMEOUT_MS, createUrlCapture(), SettleInput, DocumentWatch, NO_DOCUMENT, Pending, watchDocuments(), FrameWatch (+22 more)

### Community 15 - "test-support: test-support/src/index.ts / src/harness.ts"

Cohesion: 0.10
Nodes (31): createInMemoryStorage(), create(), { newHome, open }, AiFulfillerFactory, AiFulfillerFixture, runAiFulfillerContract(), AiProviderFactory, AiProviderFixture (+23 more)

### Community 16 - "kernel: src/fixtures.ts / Finding"

Cohesion: 0.10
Nodes (33): AI_AXE_EQUIVALENTS, Finding, findingSchema, FindingState, markIdSchema, dedupeAiAgainstRules(), namesOfFindings(), numberVisible() (+25 more)

### Community 17 - "mcp-server: mcp-server/src/format.ts / plain"

Cohesion: 0.09
Nodes (41): cleanText(), flattenText(), formatNumbers(), quoteText(), selectorTail(), FindingQuery, FoundProblem, ADDRESS_MAX (+33 more)

### Community 18 - "capture: frames.ts / frames.test.ts"

Cohesion: 0.09
Nodes (38): childOrigin(), childRegion(), childScale(), intersects(), overlap(), placeElements(), Point, Region (+30 more)

### Community 19 - "kernel: makeKernel() / makePlan()"

Cohesion: 0.12
Nodes (30): conversion, plan(), ux, analyzed(), drafts(), twoRuns(), PROJECT, twoRuns() (+22 more)

### Community 20 - "storage: src/artifact-store.ts / createDirectoryArtifactStore"

Cohesion: 0.09
Nodes (38): checkCase(), checkName(), createDirectoryArtifactStore(), ownLogin(), plainOf(), sealAgain(), settleShared(), writeSealed() (+30 more)

### Community 21 - "capture: @flawdot/capture / @flawdot/storage"

Cohesion: 0.06
Nodes (43): @flawdot/analyzer-rules, axe-core run on live page, Placing axe elements on capture marks (markForBox), @flawdot/capture, Capture error codes (LOGIN_REQUIRED, UNREACHABLE, TIMEOUT), Iframe reading (|> selectors), LivePage and boxOf, createLoginSession (manual login) (+35 more)

### Community 22 - "capture: capture/test/support/fakes.t / capture-kit.ts"

Cohesion: 0.11
Nodes (28): kit, kit, kit, Visit, kit, BOXES, harness, Measured (+20 more)

### Community 23 - "core-model: core-model/src/ports.ts / ProjectId"

Cohesion: 0.09
Nodes (21): LoginSessionDeps, Project, FindingId, ProjectId, AnnotatorCapture, ArtifactStore, FindingRepository, LoginSession (+13 more)

### Community 24 - "discovery: markup.ts / scanTags()"

Cohesion: 0.08
Nodes (29): decodeEntities(), findCode(), indexOfClosing(), isLetter(), isNameChar(), isSpace(), isXmlNameChar(), isXmlNameStart() (+21 more)

### Community 25 - "mcp-server: core-model/src/index.ts / discoveries.ts"

Cohesion: 0.09
Nodes (15): DiscoveryResult, page, ADR-0002, createDiscoveryMemory(), DiscoveryMemory, DiscoveryMemoryOptions, keyOf(), notFound() (+7 more)

### Community 26 - "web-server: routes.ts / api/files.ts"

Cohesion: 0.07
Nodes (22): readBody(), readParam(), ApiDeps, ApiKeyPort, baseName(), exportedFile(), ExportedFileInfo, notFound() (+14 more)

### Community 27 - "report-view: report-view/package.json / devDependencies"

Cohesion: 0.06
Nodes (40): axe-core, dependencies, @flawdot/annotation@workspace:_, @flawdot/core-model@workspace:_, react@19.3.1, devDependencies, axe-core@4.14.1, @fontsource/atkinson-hyperlegible@5.3.0 (+32 more)

### Community 28 - "mcp-server: mcp-server/package.json / web-server/package.json"

Cohesion: 0.06
Nodes (40): @flawdot/kernel@workspace:_, @modelcontextprotocol/client@2.4.0, dependencies, @flawdot/core-model@workspace:_, @flawdot/kernel@workspace:*, @modelcontextprotocol/server@2.4.0, zod@4.6.7, devDependencies (+32 more)

### Community 29 - "storage: artifact-store.encrypted.tes / artifact-store.project-ids.t"

Cohesion: 0.08
Nodes (24): KeyVault, SESSION_LIMITS, ArtifactStoreOptions, createMemoryKeyVault(), LOGIN_KEY_BYTES, SESSION_FILE_MAX_BYTES, newFolder, other (+16 more)

### Community 30 - "storage: storage/src/index.ts / restrict.ts"

Cohesion: 0.08
Nodes (27): createDiscoveryStore(), DISCOVERY_MAX_AGE_MS, DISCOVERY_MAX_BYTES, DISCOVERY_MAX_PAGES, DiscoveryStoreOptions, nameOf(), folders, PAGES (+19 more)

### Community 31 - "kernel: run.ts / retry.ts"

Cohesion: 0.14
Nodes (32): RunSummary, CaptureOutcome, RunStatus, RunId, Clock, cancelRun(), CancelRunDeps, FindingStateDeps (+24 more)

### Community 32 - "discovery: skeleton.ts / templates.ts"

Cohesion: 0.10
Nodes (30): inspectTemplates(), add(), languageCode(), languageForms(), MAX_LANGUAGES, isId(), isMarker(), isRootLike() (+22 more)

### Community 33 - "cli: cli/package.json / devDependencies"

Cohesion: 0.07
Nodes (38): @flawdot/ai-provider, @flawdot/capture, bin, flawdot, devDependencies, @flawdot/ai-provider@workspace:_, @flawdot/analyzer-ai@workspace:_, @flawdot/analyzer-rules@workspace:* (+30 more)

### Community 34 - "annotation: layout.ts / layout.test.ts"

Cohesion: 0.09
Nodes (37): distanceToRect(), distanceToSegment(), Point, Arrow, byNumber(), Candidate, candidate(), CANDIDATES (+29 more)

### Community 35 - "capture: capture/test/support/harness / DEFAULT_VIEWPORTS"

Cohesion: 0.08
Nodes (26): harness, LEVELS, UrlCaptureDeps, IHDR, pngSize(), SIGNATURE, contextOptionsFor(), ViewportContextOptions (+18 more)

### Community 36 - "discovery: find-pages-more-links.test.t / inspect-rendered.test.ts"

Cohesion: 0.08
Nodes (28): never(), DiscoverOptions, RenderedLinks, RenderedPage, createUrlDiscovery(), createRenderSession(), at(), discover() (+20 more)

### Community 37 - "mcp-server: mcp-server/test/progress.tes / login-wait.test.ts"

Cohesion: 0.09
Nodes (21): defaultSettings(), createLoginRegistry(), LoginRegistry, PendingLogin, createRequestQueue(), createRunRegistry(), PROJECT, plan (+13 more)

### Community 38 - "kernel: plugins.ts / isFlawDotError()"

Cohesion: 0.08
Nodes (25): ADR-0001, asFlawDotError(), AiAnalysisRequest, ViewportName, FlawDotErrorShape, isFlawDotError(), FindingDraft, AiAnalyzer (+17 more)

### Community 39 - "ai-provider: ai-provider/src/index.ts / claude.ts"

Cohesion: 0.10
Nodes (22): AnthropicTransportOptions, classifyFailure(), ClaudeCall, ClaudeProviderOptions, ClaudeReply, ClaudeTransport, LANGUAGE_NAME, DEFAULT_MCP_TIMEOUT_MS (+14 more)

### Community 40 - "web-ui: running.test.tsx / Running.tsx"

Cohesion: 0.09
Nodes (23): withPageSecret(), applyEvent(), axes(), Cell, CellPhase, emptyCell(), Progress, seedProgress() (+15 more)

### Community 41 - "web-server: web-server/src/index.ts / web-server/src/server.ts"

Cohesion: 0.13
Nodes (31): ErrorBody, errorBody(), fail(), handleError(), STATUS_OF_CODE, allowedHosts(), CHANGES_STATE, CSP (+23 more)

### Community 42 - "core-model: finding.ts / finding.test.ts"

Cohesion: 0.07
Nodes (32): Comparison, COMPARISONS, comparisonSchema, FindingContext, findingDraftSchema, FindingStateChange, findingStateSchema, fingerprint() (+24 more)

### Community 43 - "kernel: kernel/src/report.ts / kernel/test/report.test.ts"

Cohesion: 0.08
Nodes (19): compareRuns(), groupByFingerprint(), lookedAt(), RunComparison, scopeOf(), DEFAULT_HISTORY_LIMIT, loadHistory(), byNumberThenId() (+11 more)

### Community 44 - "cli: compose-web.ts / web.test.ts"

Cohesion: 0.08
Nodes (21): createAnthropicTransport(), CALL, MESSAGE, Seen, service(), folder(), env(), composeWeb() (+13 more)

### Community 45 - "capture: src/rendered-links.ts / open-menus.ts"

Cohesion: 0.09
Nodes (20): Deadline, deadlineSignal(), openClosedDetails(), readRenderedPage(), RenderedPageLimits, RenderedPageReport, MAX_DETAILS, MAX_TRIGGERS (+12 more)

### Community 46 - "core-model: scoring.ts / scoring.test.ts"

Cohesion: 0.09
Nodes (30): aiTierSchema, reportLanguageSchema, reportDataSchema, Band, band(), bandSchema, categoryPenalty(), categoryScore() (+22 more)

### Community 47 - "kernel: steps.ts / task.ts"

Cohesion: 0.10
Nodes (25): PageTarget, RuleAnalyzer, Annotator, IdGenerator, categoriesOf(), Pair, runTask(), aiStep() (+17 more)

### Community 48 - "analyzer-rules: adapter.ts / analyzer.ts"

Cohesion: 0.12
Nodes (29): axeOffenders(), axeResultsToDrafts(), byPosition(), ConvertDeps, draftFor(), firstText(), isDocumentRoot(), NODES_LOOKED_AT_MAX (+21 more)

### Community 49 - ".github: security.yml / steps"

Cohesion: 0.07
Nodes (33): concurrency, cancel-in-progress, group, name, runs-on, steps, timeout-minutes, jobs (+25 more)

### Community 50 - "ai-provider: sampleAiRequest() / helpers.ts"

Cohesion: 0.10
Nodes (18): writeFixture(), folder(), answer, busy, folderWithAnswer(), makeTempDir(), never(), scriptedProvider() (+10 more)

### Community 51 - "report-view: slices.ts / print-assets.test.ts"

Cohesion: 0.12
Nodes (24): CONTENT_WIDTH_PX, discOf(), displayWidthOf(), extentOf(), marksIn(), MIN_CUT_FRACTION, planSlices(), PRINT_PAGE (+16 more)

### Community 52 - "ai-provider: ai-provider/test/record.test / ai-provider/test/no-network."

Cohesion: 0.09
Nodes (16): createClaudeProvider(), callFor(), userTextOf(), KEY, MESSAGE, PNG, provider(), PNG (+8 more)

### Community 53 - "ai-provider: fixture-file.ts / fake-provider.ts"

Cohesion: 0.14
Nodes (23): createFakeProvider(), load(), FakeProviderOptions, asRecord(), broken(), FakeFixture, FakeStep, fixtureExists() (+15 more)

### Community 54 - "analyzer-rules: axe-results.ts / adapter-language.test.ts"

Cohesion: 0.12
Nodes (23): checkSchema, checksOf(), impactSchema, isRecord(), needsReviewOf(), nodeOf(), parseAxeResults(), ParsedAxeResults (+15 more)

### Community 55 - "analyzer-rules: ReportLanguage / catalog.ts"

Cohesion: 0.09
Nodes (24): axeEntrySchema, axeItalianTexts(), CatalogSources, createRuleCatalog(), emptyCatalog, LANGUAGES, ownFileSchema, RuleCatalog (+16 more)

### Community 56 - "capture: stabilize.ts / stabilize.test.ts"

Cohesion: 0.11
Nodes (21): BANNER_RULES, BannerRules, hidingStyleFor(), applyStyle(), HideBannersArgument, hideConsentBanners(), collectCandidates(), LazyArgument (+13 more)

### Community 57 - "kernel: kernel/test/support/fakes.ts / flawdot.test.ts"

Cohesion: 0.08
Nodes (10): AnalyzerCall, AnnotatorOptions, Answer, CaptureCall, FakeAiAnalyzerOptions, fakeIds(), KernelOptions, makeCapture() (+2 more)

### Community 58 - "discovery: src/discover.ts / rendered.ts"

Cohesion: 0.09
Nodes (12): Option, extractLinks(), MAX_LINKS_PER_PAGE, resolve(), RENDER_FIRST_LEVEL, RENDER_PAGE_CAP, RENDER_TOTAL_MS, RenderedRead (+4 more)

### Community 59 - ".github: steps / check"

Cohesion: 0.06
Nodes (31): name, runs-on, steps, strategy, timeout-minutes, concurrency, cancel-in-progress, group (+23 more)

### Community 60 - "annotation: annotator.test.ts / golden.test.ts"

Cohesion: 0.13
Nodes (25): createSharpAnnotator(), annotate(), folder, IMAGE, edges, folder, links(), PAGE_BLOCKS (+17 more)

### Community 61 - "package.json: package.json / scripts"

Cohesion: 0.07
Nodes (31): devDependencies, oxlint@1.94.0, oxlint-tsgolint@7.0.2007, prettier@3.10.1, typescript@7.0.2, vitest@5.1.0, @vitest/coverage-v8@5.1.0, engines (+23 more)

### Community 62 - "capture: capture/src/index.ts / capture/src/login.ts"

Cohesion: 0.13
Nodes (21): BrowserProvider, createChromiumProvider(), LAUNCH_FAILED, withContext(), readSessionStorage(), reportSessionStorage(), restoreSessionStorage(), createLoginSession() (+13 more)

### Community 63 - "kernel: ai-limits.test.ts / cancel-run.test.ts"

Cohesion: 0.12
Nodes (25): AiFulfillment, analyzers(), empty, pages(), plan(), url(), empty, tiled() (+17 more)

### Community 64 - "core-model: contracts.test.ts / test/fixtures.ts"

Cohesion: 0.09
Nodes (20): runSummarySchema, AnalyzerPlugin, InputPlugin, plan, summary, context, discovery, idle (+12 more)

### Community 65 - "web-ui: web-ui/test/support/fixtures / report.test.tsx"

Cohesion: 0.10
Nodes (19): ai, build(), ignoredOne, open(), previous, rule, contrast, cta (+11 more)

### Community 66 - "annotation: svg.ts / legend.ts"

Cohesion: 0.15
Nodes (21): LayoutImage, Rect, charactersOf(), glyphOf(), layoutNumeral(), layoutText(), PlacedGlyph, PlacedText (+13 more)

### Community 67 - "core-model: session.ts / SessionState"

Cohesion: 0.11
Nodes (23): RenderedLinksDeps, loginForSite(), bare(), cookieReaches(), cookieSchema, hasSessionContent(), indexedDbSchema, isAddress() (+15 more)

### Community 68 - "cli: main.ts / run-web.ts"

Cohesion: 0.12
Nodes (15): checkNode(), CHROMIUM_MISSING, chromiumInstalled(), resolveHome(), tooOld, Io, openCommand(), systemIo() (+7 more)

### Community 69 - "mcp-server: support/report.ts / set-finding-state.test.ts"

Cohesion: 0.13
Nodes (20): SetFindingStateInput, ruleGroupSchema, describeReport(), PREVIOUS, withComparison(), textOfPage(), FP, FP_A (+12 more)

### Community 70 - "web-ui: api-client.ts / main.tsx"

Cohesion: 0.10
Nodes (17): ApiClientOptions, CODES, createApiClient(), call(), discoveryProgressSchema, discoverySchema, errorBodySchema, statusSchema (+9 more)

### Community 71 - "ai-provider: parseAiResponse() / provider-fulfiller.ts"

Cohesion: 0.13
Nodes (18): cancelled(), raceAbort(), RaceOptions, Sleep, sleep(), onAbort(), throwIfAborted(), timedOut() (+10 more)

### Community 72 - "storage: extract-glyphs.mjs / secret-store.child.mjs"

Cohesion: 0.09
Nodes (19): bytes, characters, digitCell, digitHeight, font, [fontPath, toolFolder], glyphs, lines (+11 more)

### Community 73 - "capture: originOf() / navigation-errors.ts"

Cohesion: 0.17
Nodes (22): settleAndRead(), createGuard(), within(), cannotOpen(), CapturePhase, isCertificateProblem(), isDownload(), isNetworkFailure() (+14 more)

### Community 74 - "capture: navigation.ts / checkArrival()"

Cohesion: 0.16
Nodes (20): countDeclaredLanguages(), countLoginPasswordFields(), countModalPasswordFields(), ArrivalPage, ArrivalResponse, checkArrival(), checkLoginOverPage(), differingLanguagePrefixes() (+12 more)

### Community 75 - "capture: raw.ts / SELECTOR_MAX"

Cohesion: 0.14
Nodes (23): cutText(), FRAMES_LISTED_MAX, isNumber(), isRecord(), isScale(), isTextOrNull(), KINDS, NAME_RAW_MAX (+15 more)

### Community 76 - "web-ui: NewAnalysis.tsx / new-analysis.test.tsx"

Cohesion: 0.11
Nodes (21): Discovery, DiscoveryRequest, RunPlan, Status, captureCount(), costText(), MODEL_OF_TIER, addressIn() (+13 more)

### Community 77 - "core-model: domain.ts / domain.test.ts"

Cohesion: 0.12
Nodes (20): AI_TIERS, aiModeSchema, boxSchema, captureOutcomeSchema, captureSchema, captureTruncationSchema, CATEGORIES, hasNoDuplicates() (+12 more)

### Community 78 - "web-ui: web-ui/package.json / react-dom"

Cohesion: 0.09
Nodes (25): @flawdot/report-view@workspace:_, react-dom@19.3.1, dependencies, @flawdot/core-model@workspace:_, @flawdot/report-view@workspace:*, react@19.3.1, react-dom@19.3.1, react-router@8.5.5 (+17 more)

### Community 79 - "core-model: core-model/src/errors.ts / schemas.ts"

Cohesion: 0.10
Nodes (20): canonicalAddress(), ERROR_CODES, FlawDotErrorCode, flawDotErrorCodeSchema, FlawDotErrorOptions, flawDotErrorShapeSchema, RETRYABLE_BY_DEFAULT, routeOf() (+12 more)

### Community 80 - "web-ui: routes.tsx / createRoutes()"

Cohesion: 0.14
Nodes (17): DiscoveryProgress, Layout(), LINKS, createRoutes(), NotFound(), Problem(), RouteError(), open() (+9 more)

### Community 81 - "mcp-server: request-queue.ts / mcp-server/src/ports.ts"

Cohesion: 0.12
Nodes (14): ConfirmDeps, createConfirm(), ElicitRequest, ElicitResponse, ImageReader, ToolImage, RecordOutcome, RequestInbox (+6 more)

### Community 82 - "capture: capture/test/support/fixture / capture-navigation.browser.t"

Cohesion: 0.13
Nodes (17): harness, harness, closedPort(), CONTENT_TYPES, contentTypeOf(), DOWNLOAD_PATH, flipPath(), HANG_PATH (+9 more)

### Community 83 - "analyzer-rules: analyzer-rules/package.json / dependencies"

Cohesion: 0.10
Nodes (23): dependencies, axe-core@4.14.1, @axe-core/playwright@4.14.0, @flawdot/core-model@workspace:_, playwright-core@1.65.1, zod@4.6.7, devDependencies, @flawdot/capture@workspace:_ (+15 more)

### Community 84 - "analyzer-ai: parse-pack.ts / parsePackMarkdown()"

Cohesion: 0.15
Nodes (19): entries, OUTPUT, PACKS, RuleKeySpec, CATEGORY_OF, fail(), FRONT_KEYS, normalizeSource() (+11 more)

### Community 85 - "analyzer-rules: evidence.ts / dataOf()"

Cohesion: 0.15
Nodes (22): allowedAttrData, attributeNotAllowed(), contrast(), contrastData, dataOf(), decimal(), Extractor, EXTRACTORS (+14 more)

### Community 86 - "capture: set-of-marks.ts / set-of-marks-cut.test.ts"

Cohesion: 0.15
Nodes (16): byDocument(), byPriority(), byReadingOrder(), cleanName(), dropOutsideCut(), hasUsableBox(), isUsable(), KIND_PRIORITY (+8 more)

### Community 87 - "mcp-server: format-site.ts / cancel.ts"

Cohesion: 0.19
Nodes (21): describeProgress(), plural(), BAND_TEXT, describeAlreadyOver(), describeCancel(), describeClosedOrphan(), describeDiscovery(), describeEstimate() (+13 more)

### Community 88 - "report-view: @flawdot/report-view / renderMarksSvg / renderMarks"

Cohesion: 0.10
Nodes (22): @flawdot/annotation/browser entry, Atkinson Bold glyph outlines (no font, no text), layoutMarks (45/90 degree arrow placement), Annotation legend placement, renderMarksSvg / renderMarksBody, createMarkdownExporter, createPdfExporter, createPngExporter (+14 more)

### Community 89 - "capture: capture/package.json / playwright-core"

Cohesion: 0.10
Nodes (21): dependencies, @flawdot/core-model@workspace:*, playwright-core@1.65.1, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, playwright-core (+13 more)

### Community 90 - "cli: run-mcp.test.ts / support/io.ts"

Cohesion: 0.16
Nodes (11): timeOnce(), setup(), connected(), fakeCore(), forever(), setup(), FakeIo, fakeIo() (+3 more)

### Community 91 - "core-model: analysis.ts / history-contracts.test.ts"

Cohesion: 0.13
Nodes (15): analysisPlanSchema, count, hasNoDuplicates(), pagesPlan(), pageTemplate(), setFindingStateInputSchema, pathOf(), findingStateChangeSchema (+7 more)

### Community 92 - "web-server: api.ts / packages_core_model_src_inde"

Cohesion: 0.19
Nodes (15): ApiFlawDot, put(), startRun(), body, ApiHarness, asJson(), fakeHandle(), FINGERPRINT (+7 more)

### Community 93 - "analyzer-rules: ref_node_http / analyzer-rules/test/support/"

Cohesion: 0.12
Nodes (10): FixtureServer, ROOT, startFixtureServer(), listenOnSafePort(), UNSAFE_PORTS, UNSAFE_PORTS, isUnsafePort(), listenOnSafePort() (+2 more)

### Community 94 - "capture: login.browser.test.ts / login-storage.browser.test.t"

Cohesion: 0.12
Nodes (8): cookie(), harness, stateOf(), database, harness, LOGIN_SET_PATH, PRIVATE_PATH, SESSION_SENTINEL

### Community 95 - "cli: e2e-ui/harness.ts / flow.e2e.ts"

Cohesion: 0.16
Nodes (10): expectNoSeriousViolations(), fakeAi(), FixtureSite, Harness, memorySecrets(), memoryVault(), page(), startFixtureSite() (+2 more)

### Community 96 - "core-model: core-model/src/report.ts / record-fixtures.record.ts"

Cohesion: 0.14
Nodes (13): createIdGenerator(), systemClock, timePart(), categorySchema, severitySchema, findingIdSchema, projectIdSchema, runIdSchema (+5 more)

### Community 97 - "core-model: ai-request.ts / ai-request.test.ts"

Cohesion: 0.12
Nodes (17): AI_MODEL_LABEL, AiModel, byRank(), Candidate, DroppedFinding, droppedInAnswer(), DroppedReason, normalizeRuleKey() (+9 more)

### Community 98 - "web-ui: Report.tsx / Report()"

Cohesion: 0.11
Nodes (9): COMPARISONS, FORMATS, isOf(), messageOf(), REASONS, Report(), exportAs(), ignore() (+1 more)

### Community 99 - "analyzer-ai: src/pack.ts / build-requests.ts"

Cohesion: 0.19
Nodes (14): buildRequests(), planTiles(), requestIdFor(), TilePlan, LANGUAGE_NAMES, promptVersion(), renderInstructions(), pack (+6 more)

### Community 100 - "kernel: src/runs.ts / AnalysisPlan"

Cohesion: 0.13
Nodes (6): AnalysisPlan, ProgressEvent, createEventChannel(), EventChannel, RunHandle, TrackedRun

### Community 101 - "scripts: check-task.mjs / bail()"

Cohesion: 0.12
Nodes (12): bail(), defaultPhases(), limits, limitsFile, onCi, phasesFile, pnpm(), readJson() (+4 more)

### Community 102 - "analyzer-rules: adapter.test.ts / analyzer.test.ts"

Cohesion: 0.13
Nodes (10): ParsedViolation, convert(), deps, deps, fakePage, neverAborted, box(), element() (+2 more)

### Community 103 - "kernel: finding-state.ts / Run"

Cohesion: 0.20
Nodes (9): Run, RunRepository, RunFindings, renumberAndRedraw(), setFindingState(), keptFindings(), earlierRun(), loadReport() (+1 more)

### Community 104 - "discovery: fetch-http.test.ts / fetch-http-gzip.test.ts"

Cohesion: 0.18
Nodes (11): answering(), open, serve(), open, serve(), listenOnSafePort(), UNSAFE_PORTS, closedOrigin() (+3 more)

### Community 105 - "web-server: app.ts / security.test.ts"

Cohesion: 0.19
Nodes (8): cookieOnly, Harness, makeHarness(), ORIGIN, PAGE_SECRET, PORT, testApi(), TOKEN

### Community 106 - "analyzer-ai: analyzer-ai/package.json / devDependencies"

Cohesion: 0.13
Nodes (17): dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/ai-provider@workspace:_, @flawdot/test-support@workspace:*, @types/node@24.19.2, exports, @flawdot/core-model (+9 more)

### Community 107 - "tsconfig.base.json: compilerOptions / tsconfig.base.json"

Cohesion: 0.11
Nodes (17): compilerOptions, composite, declaration, exactOptionalPropertyTypes, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 108 - "analyzer-ai: run-analyzer.ts / analyzer-ai/test/no-network."

Cohesion: 0.17
Nodes (13): API_HOST, KEY_START, SDK, sourceFiles, src, ANSWERS, hostilePage(), finding() (+5 more)

### Community 109 - "exporters: exporters/package.json / @flawdot/storage"

Cohesion: 0.14
Nodes (16): @flawdot/storage@workspace:_, devDependencies, @flawdot/storage@workspace:_, markdown-it@14.3.4, @types/markdown-it@14.1.2, @types/node@24.19.2, exports, name (+8 more)

### Community 110 - "kernel: vitest / kept-findings.test.ts"

Cohesion: 0.12
Nodes (5): opts, result, pages, css, vitest

### Community 111 - "analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t"

Cohesion: 0.17
Nodes (12): analyze(), analyzed, harness, RECT_OF, rectsOf(), Analyzed, idleSignal, PROJECT_ID (+4 more)

### Community 112 - "annotation: annotation/package.json / dependencies"

Cohesion: 0.13
Nodes (15): dependencies, @flawdot/core-model@workspace:*, sharp@0.35.5, devDependencies, @types/node@24.19.2, exports, ./browser, sharp (+7 more)

### Community 113 - "annotation: annotator.ts / theme.ts"

Cohesion: 0.24
Nodes (7): SharpAnnotatorDeps, ShrinkLimits, shrinkPng(), ShrunkPng, DEFAULT_THEME, MarkTheme, sharp

### Community 114 - "web-ui: Settings.tsx / ApiClient"

Cohesion: 0.16
Nodes (6): ApiClient, ApiError, ConnectClaude(), Phase, CATEGORY_LABEL, Settings()

### Community 115 - "capture: ref_playwright_core / marked.test.ts"

Cohesion: 0.19
Nodes (10): readAriaSnapshot(), timeouts, element(), fakePage(), input(), Script, pngBytes(), rejectionOf() (+2 more)

### Community 116 - "core-model: core-model/src/estimate.ts / AiMode"

Cohesion: 0.20
Nodes (12): AiMode, count(), ESTIMATE, estimateRun(), RunEstimate, accurate, economy, none (+4 more)

### Community 117 - "scripts: diff-coverage.mjs / addLine()"

Cohesion: 0.13
Nodes (9): baseArg, changed, lcov, lcovPath, MIN, misses, top, tracked (+1 more)

### Community 118 - "analyzer-ai: analyzers.ts / Category"

Cohesion: 0.33
Nodes (10): aiAnalyzers, conversionAnalyzer, packById(), uiVisualAnalyzer, uxUsabilityAnalyzer, PromptPack, Expected, EXPECTED (+2 more)

### Community 119 - "discovery: discovery/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 120 - "test-support: test-support/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 121 - "analyzer-ai: create-ai-analyzer.ts / create-ai-analyzer.test.ts"

Cohesion: 0.27
Nodes (7): createAiAnalyzer(), ADR-0001, identityOf(), mergeTileDrafts(), ruleKeySet(), draft(), DraftOptions

### Community 122 - "analyzer-rules: principle.ts / analyzer-rules/src/index.ts"

Cohesion: 0.27
Nodes (9): BEST_PRACTICE_LABEL, byNumber(), criteriaFromTags(), PLAIN_RULE_LABEL, principleFor(), NAMES, WCAG_CRITERIA, WcagCriteriaTable (+1 more)

### Community 123 - "annotation: golden.ts / annotation/test/support/pixe"

Cohesion: 0.22
Nodes (11): CHANNEL_TOLERANCE, compareGolden(), GOLDEN_FOLDER, GoldenResult, MAX_DIFFERING_SHARE, differingShare(), isColor(), pixelAt() (+3 more)

### Community 124 - "core-model: core-model/package.json / dependencies"

Cohesion: 0.18
Nodes (12): dependencies, tldts@7.6.6, zod@4.6.7, exports, tldts, zod, name, private (+4 more)

### Community 125 - ".oxlintrc.json: .oxlintrc.json / rules"

Cohesion: 0.17
Nodes (11): categories, correctness, ignorePatterns, options, typeAware, overrides, plugins, rules (+3 more)

### Community 126 - "analyzer-ai: conversion prompt pack v3 / ux-usability prompt pack v4"

Cohesion: 0.20
Nodes (11): applicable:false for pages without an action, conversion prompt pack v3, conversion rule keys (12), conversion Security section, ui-visual prompt pack v4, ui-visual rule keys (15), ui-visual Security section, Nielsen heuristics basis (+3 more)

### Community 127 - "capture: src/measure-path.ts / boxOfPath()"

Cohesion: 0.33
Nodes (9): ElementRect, findElement(), rectOf(), boxOfPath(), isNumber(), isPath(), isSelector(), readRect() (+1 more)

### Community 128 - "core-model: sha256.ts / sha256Hex()"

Cohesion: 0.27
Nodes (9): at(), fractionalBits(), INITIAL_HASH, padded(), PRIMES, rotateRight(), ROUND_CONSTANTS, sha256Hex() (+1 more)

### Community 129 - "core-model: marks.ts / marks.test.ts"

Cohesion: 0.27
Nodes (7): BOX_TOLERANCE_PX, contains(), isOnPage(), Marked, markForBox(), pick(), sameBox()

### Community 130 - "cli: dependencies / @anthropic-ai/sdk"

Cohesion: 0.20
Nodes (10): dependencies, @anthropic-ai/sdk@1.24.0, @flawdot/core-model@workspace:*, dependencies, @anthropic-ai/sdk@1.24.0, axe-core@4.14.1, @napi-rs/keyring@2.1.2, sharp@0.35.5 (+2 more)

### Community 131 - "analyzer-ai: pack-sync.test.ts / pack-version.test.ts"

Cohesion: 0.24
Nodes (6): GENERATED_PACKS, GeneratedPack, files, PACKS, RELEASED, schemaSha256

### Community 132 - "analyzer-rules: severity.ts / severity.test.ts"

Cohesion: 0.33
Nodes (8): AxeImpact, BEST_PRACTICE_TAG, SEVERITY_OF_IMPACT, SEVERITY_OF_RULE, SeverityInput, severityOf(), of(), severityOf()

### Community 133 - "core-model: events.ts / events.test.ts"

Cohesion: 0.22
Nodes (8): runStatusSchema, pageStep, Phase, PHASES, phaseSchema, progressEventSchema, step, validEvents

### Community 134 - "core-model: element-path.ts / parseSelectorPath()"

Cohesion: 0.40
Nodes (8): formatSelectorPath(), mapSelectorPath(), parseSelectorPath(), PieceRole, SELECTOR_FRAME_SEPARATOR, SELECTOR_PATH_STEPS_MAX, SELECTOR_SHADOW_SEPARATOR, split()

### Community 135 - "report-view: compilerOptions / report-view/tsconfig.json"

Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, outDir, rootDir, types, extends, include (+1 more)

### Community 136 - "web-ui: compilerOptions / web-ui/tsconfig.json"

Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, outDir, rootDir, types, extends, include (+1 more)

### Community 137 - "scripts: bench-gate.mjs / bail()"

Cohesion: 0.22
Nodes (7): bail(), ids, limits, limitsFile, readJson(), resultsFolder, rows

### Community 138 - "scripts: floor-guard.mjs / scan()"

Cohesion: 0.27
Nodes (9): APPROVED_OSV_CONFIG, argBase, bail(), findings, flag(), git(), scan(), top (+1 more)

### Community 139 - "ai-provider: ai-provider/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 140 - "analyzer-ai: analyzer-ai/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 141 - "analyzer-rules: analyzer-rules/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 142 - "annotation: annotation/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 143 - "capture: capture/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 144 - "core-model: ids.ts / numbering.ts"

Cohesion: 0.36
Nodes (7): MarkId, compare(), compareEntries(), Entry, getOrCreate(), numberFindings(), numbersOf()

### Community 146 - "discovery: discovery/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 147 - "mcp-server: request-queue.test.ts / answer()"

Cohesion: 0.25
Nodes (6): answer(), finding(), R1, R2, request(), never()

### Community 148 - "mcp-server: mcp-server/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 149 - "report-view: generate-print-assets.mjs / fonts"

Cohesion: 0.25
Nodes (8): body, css, EXPECTED_SHA256, fonts, fontsource, header, OUTPUT, unicodeRange()

### Community 150 - "test-support: test-support/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 151 - "web-ui: History.tsx / packages_core_model_src_inde"

Cohesion: 0.29
Nodes (5): BAND, History(), HistoryData, STATUS, when()

### Community 152 - "exporters: exporters/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 153 - "kernel: kernel/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 154 - "storage: storage/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 155 - "web-server: web-server/tsconfig.json / compilerOptions"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, rootDir, types, extends, include, references

### Community 156 - "pnpm-workspace.yaml: pnpm-workspace.yaml / overrides"

Cohesion: 0.25
Nodes (7): blockExoticSubdeps, minimumReleaseAge, minimumReleaseAgeExclude, overrides, cross-spawn, packages, trustPolicy

### Community 157 - "analyzer-rules: analyzer-rules/src/text.ts / sanitizeText()"

Cohesion: 0.48
Nodes (5): cutTo(), INVISIBLE_RANGES, isInvisible(), sanitizeText(), withoutInvisible()

### Community 158 - "core-model: @flawdot/core-model README / parseOrThrow and strict Zod "

Cohesion: 0.29
Nodes (6): @flawdot/core-model README, Finding fingerprint (template based), numberFindings and markForBox, Ports and plugin interfaces, Score formula 100*e^(-penalty/40), toDrafts (AI response to finding drafts)

### Community 159 - "kernel: report-groups.ts / groupByRule()"

Cohesion: 0.48
Nodes (6): SuggestionList, AI_SHOWN_PER_CATEGORY, byNumber(), groupByRule(), severityRank(), suggestionLists()

### Community 160 - "core-model: core-model/tsconfig.json / compilerOptions"

Cohesion: 0.29
Nodes (6): compilerOptions, outDir, rootDir, extends, include, ../../tsconfig.base.json

### Community 161 - "kernel: kernel/src/pool.ts / kernel/test/pool.test.ts"

Cohesion: 0.38
Nodes (3): assertLimit(), mapPool(), never

### Community 162 - "cli: scripts / build"

Cohesion: 0.33
Nodes (6): scripts, build, e2e:ui, record-fixtures, test, test:dist

### Community 163 - "storage: memory/settings.ts / Settings"

Cohesion: 0.60
Nodes (4): Settings, createSettingsRepository(), SettingsStorage, mergeSettings()

### Community 165 - "report-view: styles.test.ts / luminance()"

Cohesion: 0.47
Nodes (4): channel(), contrast(), css, luminance()

### Community 166 - "ai-provider: @flawdot/ai-provider package / Fixture files (answer, error"

Cohesion: 0.40
Nodes (5): Fixture files (answer, error, sequence), Rules every fulfiller follows (no retry on AI_AUTH etc.), N1 no-network test and A1 import boundary, @flawdot/ai-provider package, Fixture recorder in packages/cli/record

### Community 167 - "annotation: svg.test.ts / renderMarksSvg()"

Cohesion: 0.60
Nodes (4): renderMarksSvg(), IMAGE, one(), svgOf()

### Community 168 - "cli: ../../tsconfig.base.json / cli/tsconfig.json"

Cohesion: 0.40
Nodes (4): extends, include, references, ../../tsconfig.base.json

### Community 169 - "cli: compilerOptions / outDir"

Cohesion: 0.40
Nodes (5): compilerOptions, outDir, resolveJsonModule, rootDir, types

### Community 170 - "storage: sqlite.hold-lock.mjs / { DatabaseSync }"

Cohesion: 0.40
Nodes (3): { DatabaseSync }, db, [file, begin, holdMs, sql]

### Community 171 - "web-server: @flawdot/web-server package / createWebServer / createWebA"

Cohesion: 0.40
Nodes (5): createWebServer / createWebApp, Middleware table (headers, Host, token, Origin, size), @flawdot/web-server package, Safe static file serving, Abuse tests (security, static, listen)

### Community 172 - "analyzer-ai: @flawdot/analyzer-ai / createAiAnalyzer factory and"

Cohesion: 0.50
Nodes (4): @flawdot/analyzer-ai, createAiAnalyzer factory and aiAnalyzers, mergeTileDrafts (two tiles, one problem), Prompt packs (md + generated ts, version rules)

### Community 176 - "README.md: FlawDot (product) / Code map (graphify dependenc"

Cohesion: 0.50
Nodes (4): Code map (graphify dependency map), FlawDot (product), npx flawdot local server + browser UI, Verified (axe) vs AI suggestion badges

### Community 177 - "test-support: @flawdot/test-support / Contract suites runXContract"

Cohesion: 0.67
Nodes (3): Contract suites runXContract(factory), Proof a suite bites (44 rules broken, 44 killed), @flawdot/test-support

## Ambiguous Edges - Review These

- `createSecretStore (keyring or file)` → `@flawdot/mcp-server` [AMBIGUOUS]
  packages/storage/README.md · relation: conceptually_related_to

## Knowledge Gaps

- **68 isolated node(s):** `ADR-0001`, `ADR-0001`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` (+63 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1607 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `kernel: vitest / kept-findings.test.ts` to `exporters: ReportData / markdown.test.ts`, `storage: create.ts / secrets.support.ts`, `report-view: report-view/test/support/fix / print-render.test.tsx`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `storage: ref_node_fs / ref_node_path`, `storage: FlawDotError / db.ts`, `discovery: find-pages.ts / AbortSignalLike`, `report-view: labels/index.ts / PrintSection.tsx`, `mcp-server: result.ts / tool.ts`, `report-view: markdown-render.ts / model/index.ts`, `mcp-server: connect.ts / connect()`, `cli: compose-core.ts / compose-core-storage.test.ts`, `kernel: flawdot.ts / kernel/src/index.ts`, `capture: capture.ts / createUrlCapture()`, `test-support: test-support/src/index.ts / src/harness.ts`, `kernel: src/fixtures.ts / Finding`, `mcp-server: mcp-server/src/format.ts / plain`, `capture: frames.ts / frames.test.ts`, `kernel: makeKernel() / makePlan()`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `capture: capture/test/support/fakes.t / capture-kit.ts`, `discovery: markup.ts / scanTags()`, `mcp-server: core-model/src/index.ts / discoveries.ts`, `storage: artifact-store.encrypted.tes / artifact-store.project-ids.t`, `storage: storage/src/index.ts / restrict.ts`, `kernel: run.ts / retry.ts`, `discovery: skeleton.ts / templates.ts`, `annotation: layout.ts / layout.test.ts`, `capture: capture/test/support/harness / DEFAULT_VIEWPORTS`, `discovery: find-pages-more-links.test.t / inspect-rendered.test.ts`, `mcp-server: mcp-server/test/progress.tes / login-wait.test.ts`, `kernel: plugins.ts / isFlawDotError()`, `web-ui: running.test.tsx / Running.tsx`, `web-server: web-server/src/index.ts / web-server/src/server.ts`, `core-model: finding.ts / finding.test.ts`, `kernel: kernel/src/report.ts / kernel/test/report.test.ts`, `cli: compose-web.ts / web.test.ts`, `capture: src/rendered-links.ts / open-menus.ts`, `core-model: scoring.ts / scoring.test.ts`, `kernel: steps.ts / task.ts`, `analyzer-rules: adapter.ts / analyzer.ts`, `ai-provider: sampleAiRequest() / helpers.ts`, `report-view: slices.ts / print-assets.test.ts`, `ai-provider: ai-provider/test/record.test / ai-provider/test/no-network.`, `ai-provider: fixture-file.ts / fake-provider.ts`, `analyzer-rules: axe-results.ts / adapter-language.test.ts`, `analyzer-rules: ReportLanguage / catalog.ts`, `capture: stabilize.ts / stabilize.test.ts`, `kernel: kernel/test/support/fakes.ts / flawdot.test.ts`, `discovery: src/discover.ts / rendered.ts`, `annotation: annotator.test.ts / golden.test.ts`, `package.json: package.json / scripts`, `capture: capture/src/index.ts / capture/src/login.ts`, `kernel: ai-limits.test.ts / cancel-run.test.ts`, `core-model: contracts.test.ts / test/fixtures.ts`, `web-ui: web-ui/test/support/fixtures / report.test.tsx`, `annotation: svg.ts / legend.ts`, `core-model: session.ts / SessionState`, `cli: main.ts / run-web.ts`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `web-ui: api-client.ts / main.tsx`, `ai-provider: parseAiResponse() / provider-fulfiller.ts`, `capture: originOf() / navigation-errors.ts`, `capture: navigation.ts / checkArrival()`, `capture: raw.ts / SELECTOR_MAX`, `web-ui: NewAnalysis.tsx / new-analysis.test.tsx`, `core-model: domain.ts / domain.test.ts`, `core-model: core-model/src/errors.ts / schemas.ts`, `web-ui: routes.tsx / createRoutes()`, `mcp-server: request-queue.ts / mcp-server/src/ports.ts`, `capture: capture/test/support/fixture / capture-navigation.browser.t`, `analyzer-ai: parse-pack.ts / parsePackMarkdown()`, `capture: set-of-marks.ts / set-of-marks-cut.test.ts`, `cli: run-mcp.test.ts / support/io.ts`, `core-model: analysis.ts / history-contracts.test.ts`, `web-server: api.ts / packages_core_model_src_inde`, `analyzer-rules: ref_node_http / analyzer-rules/test/support/`, `capture: login.browser.test.ts / login-storage.browser.test.t`, `cli: e2e-ui/harness.ts / flow.e2e.ts`, `core-model: core-model/src/report.ts / record-fixtures.record.ts`, `core-model: ai-request.ts / ai-request.test.ts`, `analyzer-ai: src/pack.ts / build-requests.ts`, `kernel: src/runs.ts / AnalysisPlan`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `discovery: fetch-http.test.ts / fetch-http-gzip.test.ts`, `web-server: app.ts / security.test.ts`, `analyzer-ai: run-analyzer.ts / analyzer-ai/test/no-network.`, `analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t`, `annotation: annotator.ts / theme.ts`, `capture: ref_playwright_core / marked.test.ts`, `core-model: core-model/src/estimate.ts / AiMode`, `analyzer-ai: analyzers.ts / Category`, `analyzer-ai: create-ai-analyzer.ts / create-ai-analyzer.test.ts`, `analyzer-rules: principle.ts / analyzer-rules/src/index.ts`, `capture: src/measure-path.ts / boxOfPath()`, `core-model: sha256.ts / sha256Hex()`, `core-model: marks.ts / marks.test.ts`, `analyzer-ai: pack-sync.test.ts / pack-version.test.ts`, `analyzer-rules: severity.ts / severity.test.ts`, `core-model: events.ts / events.test.ts`, `core-model: element-path.ts / parseSelectorPath()`, `core-model: schemas.test.ts / packages_core_model_src_inde`, `mcp-server: request-queue.test.ts / answer()`, `analyzer-rules: analyzer-rules/src/text.ts / sanitizeText()`, `kernel: kernel/src/pool.ts / kernel/test/pool.test.ts`, `report-view: styles.test.ts / luminance()`, `annotation: svg.test.ts / renderMarksSvg()`, `core-model: core-model/test/tiles.test.t / at()`, `discovery: same-origin.test.ts / reply()`?**
  _High betweenness centrality (0.227) - this node is a cross-community bridge._
- **What connects `ADR-0001`, `ADR-0001`, `../../tsconfig.base.json` to the rest of the system?**
  _68 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `exporters: ReportData / markdown.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06785225718194254 - nodes in this community are weakly interconnected._
- **Why does `FlawDotError` connect `storage: FlawDotError / db.ts` to `storage: create.ts / secrets.support.ts`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `discovery: find-pages.ts / AbortSignalLike`, `mcp-server: result.ts / tool.ts`, `mcp-server: connect.ts / connect()`, `cli: compose-core.ts / compose-core-storage.test.ts`, `kernel: flawdot.ts / kernel/src/index.ts`, `capture: capture.ts / createUrlCapture()`, `test-support: test-support/src/index.ts / src/harness.ts`, `kernel: src/fixtures.ts / Finding`, `mcp-server: mcp-server/src/format.ts / plain`, `capture: frames.ts / frames.test.ts`, `kernel: makeKernel() / makePlan()`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `mcp-server: request-queue.test.ts / answer()`, `capture: capture/test/support/fakes.t / capture-kit.ts`, `core-model: core-model/src/ports.ts / ProjectId`, `mcp-server: core-model/src/index.ts / discoveries.ts`, `storage: artifact-store.encrypted.tes / artifact-store.project-ids.t`, `storage: storage/src/index.ts / restrict.ts`, `kernel: run.ts / retry.ts`, `kernel: kernel/src/pool.ts / kernel/test/pool.test.ts`, `capture: capture/test/support/harness / DEFAULT_VIEWPORTS`, `discovery: find-pages-more-links.test.t / inspect-rendered.test.ts`, `mcp-server: mcp-server/test/progress.tes / login-wait.test.ts`, `kernel: plugins.ts / isFlawDotError()`, `core-model: finding.ts / finding.test.ts`, `kernel: kernel/src/report.ts / kernel/test/report.test.ts`, `capture: src/rendered-links.ts / open-menus.ts`, `core-model: scoring.ts / scoring.test.ts`, `kernel: steps.ts / task.ts`, `analyzer-rules: adapter.ts / analyzer.ts`, `core-model: core-model/test/tiles.test.t / at()`, `ai-provider: sampleAiRequest() / helpers.ts`, `ai-provider: fixture-file.ts / fake-provider.ts`, `analyzer-rules: axe-results.ts / adapter-language.test.ts`, `analyzer-rules: ReportLanguage / catalog.ts`, `capture: stabilize.ts / stabilize.test.ts`, `discovery: src/discover.ts / rendered.ts`, `annotation: annotator.test.ts / golden.test.ts`, `capture: capture/src/index.ts / capture/src/login.ts`, `kernel: ai-limits.test.ts / cancel-run.test.ts`, `annotation: svg.ts / legend.ts`, `core-model: session.ts / SessionState`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `ai-provider: parseAiResponse() / provider-fulfiller.ts`, `capture: originOf() / navigation-errors.ts`, `capture: raw.ts / SELECTOR_MAX`, `core-model: core-model/src/errors.ts / schemas.ts`, `mcp-server: request-queue.ts / mcp-server/src/ports.ts`, `capture: capture/test/support/fixture / capture-navigation.browser.t`, `core-model: analysis.ts / history-contracts.test.ts`, `analyzer-ai: src/pack.ts / build-requests.ts`, `kernel: src/runs.ts / AnalysisPlan`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `kernel: finding-state.ts / Run`, `kernel: vitest / kept-findings.test.ts`, `annotation: annotator.ts / theme.ts`, `core-model: core-model/src/estimate.ts / AiMode`, `analyzer-ai: analyzers.ts / Category`, `capture: src/measure-path.ts / boxOfPath()`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._
- **Should `storage: create.ts / secrets.support.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06022408963585434 - nodes in this community are weakly interconnected._
- **Why does `@axe-core/playwright` connect `analyzer-rules: analyzer-rules/package.json / dependencies` to `analyzer-rules: adapter.ts / analyzer.ts`, `cli: cli/package.json / devDependencies`, `cli: e2e-ui/harness.ts / flow.e2e.ts`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `createSecretStore (keyring or file)` and `@flawdot/mcp-server`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
