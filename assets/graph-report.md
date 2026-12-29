# Graph Report - FlawDot (2026-12-29)

## Corpus Check

- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 4120 nodes · 12183 edges · 151 communities (146 shown, 5 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 165 edges (avg confidence: 0.85)

## Community Hubs (Navigation)

- storage: ref_node_fs / ref_node_path
- discovery: find-pages.test.ts / find-pages-rendered.test.ts
- discovery: AbortSignalLike / find-pages.ts
- exporters: ReportData / markdown.test.ts
- kernel: kernel/test/support/fakes.ts / makeKernel()
- storage: db.ts / sqlite/storage.ts
- storage: storage/src/index.ts / create.ts
- mcp-server: connect.ts / connect()
- report-view: markdown-render.ts / model/index.ts
- storage: src/artifact-store.ts / createDirectoryArtifactStore
- report-view: print-render.test.tsx / print-layout.browser.test.ts
- storage: secrets.support.ts / secrets.create.test.ts
- core-model: RunId / core-model/src/ports.ts
- mcp-server: progress.test.ts / login-wait.test.ts
- capture: capture.ts / createUrlCapture()
- kernel: src/fixtures.ts / runId()
- capture: frames.ts / frames.test.ts
- mcp-server: result.ts / tool.ts
- kernel: steps.ts / task.ts
- capture: @flawdot/capture / @flawdot/storage
- mcp-server: mcp-server/src/format.ts / plain
- test-support: test-support/src/index.ts / src/harness.ts
- kernel: kernel/src/report.ts / finding-state.ts
- discovery: skeleton.ts / templates.ts
- discovery: src/discover.ts / find-pages-more-links.test.t
- report-view: browser.ts / finding-list.test.tsx
- report-view: compilerOptions / cli/tsconfig.json
- discovery: markup.ts / scanTags()
- capture: src/rendered-links.ts / isFlawDotError()
- capture: Capture / capture-kit.ts
- mcp-server: format-site.ts / cancel.ts
- cli: cli/package.json / devDependencies
- report-view: labels/index.ts / Labels
- ai-provider: fixture-file.ts / ai-provider/src/index.ts
- report-view: PrintSection.tsx / slices.ts
- mcp-server: core-model/src/index.ts / discoveries.ts
- core-model: session.ts / SessionState
- kernel: kernel/package.json / @flawdot/core-model
- annotation: layout.ts / layout.test.ts
- capture: capture/src/login.ts / capture/src/index.ts
- kernel: flawdot.ts / kernel/src/index.ts
- core-model: scoring.ts / scoring.test.ts
- analyzer-rules: catalog.ts / adapter-language.test.ts
- kernel: run.ts / retry.ts
- .github: security.yml / steps
- analyzer-rules: adapter.ts / analyzer.ts
- core-model: zod / core-model/src/errors.ts
- capture: stabilize.ts / stabilize.test.ts
- report-view: report-view/package.json / devDependencies
- core-model: domain.ts / core-model/src/report.ts
- .github: steps / check
- annotation: annotator.test.ts / golden.test.ts
- core-model: finding.ts / finding.test.ts
- package.json: package.json / scripts
- capture: capture/test/support/fixture / capture-navigation.browser.t
- cli: compose-core.ts / system.ts
- capture: capture/test/support/fakes.t / capture/test/support/harness
- core-model: test/fixtures.ts / ids.ts
- mcp-server: support/report.ts / set-finding-state.test.ts
- kernel: FlawDotError / ai-session.ts
- analyzer-ai: @flawdot/ai-provider / ui-visual prompt pack (v3)
- storage: extract-glyphs.mjs / secret-store.child.mjs
- capture: navigation.ts / checkArrival()
- kernel: vitest / cancel-run.test.ts
- ai-provider: sampleAiRequest() / helpers.ts
- analyzer-rules: analyzer-rules/package.json / dependencies
- analyzer-rules: axe-results.ts / parseAxeResults()
- capture: raw.ts / raw.test.ts
- report-view: report-view/test/support/fix / exporters/test/support/fixtu
- analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t
- core-model: Finding / numbering.test.ts
- core-model: analysis.ts / singlePagePlan()
- analyzer-ai: parse-pack.ts / parsePackMarkdown()
- analyzer-ai: src/pack.ts / build-requests.ts
- analyzer-rules: evidence.ts / dataOf()
- capture: originOf() / navigation-errors.ts
- mcp-server: mcp-server/package.json / dependencies
- ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts
- report-view: @flawdot/report-view / renderMarksSvg / renderMarks
- exporters: exporters/package.json / @flawdot/storage
- core-model: contracts.test.ts / AiFulfiller
- discovery: fetch-http.test.ts / fetch-http-gzip.test.ts
- analyzer-rules: adapter.test.ts / analyzer.test.ts
- capture: login.browser.test.ts / login-storage.browser.test.t
- capture: set-of-marks.ts / set-of-marks-cut.test.ts
- core-model: plugins.ts / ai-request.ts
- analyzer-ai: analyzer-ai/package.json / devDependencies
- cli: run-mcp.test.ts / support/io.ts
- scripts: check-task.mjs / bail()
- annotation: legend.ts / glyphs.ts
- cli: main.ts / src/io.ts
- mcp-server: request-queue.ts / mcp-server/src/ports.ts
- capture: capture/package.json / playwright-core
- cli: compose-core-storage.test.ts / compose-core.test.ts
- tsconfig.base.json: compilerOptions / tsconfig.base.json
- ai-provider: ai-provider/package.json / devDependencies
- cli: discovery-store.ts / discovery-store.test.ts
- core-model: ai-request.test.ts / capture-limits.test.ts
- annotation: annotator.ts / theme.ts
- annotation: annotation/test/support/buil / finding()
- cli: compose-mcp.ts / run-mcp.ts
- annotation: annotation/package.json / dependencies
- annotation: svg.ts / renderMarksBody()
- kernel: ai-limits.test.ts / report-ai.test.ts
- scripts: diff-coverage.mjs / addLine()
- kernel: AiAnalysisRequest / ai-analysis.test.ts
- analyzer-ai: analyzers.ts / analyzers.test.ts
- capture: ref_playwright_core / marked.test.ts
- core-model: core-model/src/estimate.ts / estimate.test.ts
- discovery: discovery/package.json / dependencies
- test-support: test-support/package.json / dependencies
- analyzer-rules: principle.ts / analyzer-rules/src/index.ts
- core-model: core-model/package.json / dependencies
- .oxlintrc.json: .oxlintrc.json / rules
- analyzer-ai: run-analyzer.ts / createProviderFulfiller()
- capture: src/measure-path.ts / boxOfPath()
- test-support: compose.browser.test.ts / ref_node_http
- core-model: Element / marks.ts
- core-model: sha256.ts / sha256Hex()
- analyzer-ai: PromptPack / pack-sync.test.ts
- analyzer-rules: severity.ts / severity.test.ts
- capture: capture-marked.browser.test. / capture/src/png.ts
- core-model: element-path.ts / parseSelectorPath()
- scripts: bench-gate.mjs / bail()
- scripts: floor-guard.mjs / scan()
- ai-provider: ai-provider/tsconfig.json / compilerOptions
- analyzer-ai: analyzer-ai/tsconfig.json / compilerOptions
- analyzer-rules: analyzer-rules/tsconfig.json / compilerOptions
- annotation: annotation/tsconfig.json / compilerOptions
- capture: capture/tsconfig.json / compilerOptions
- discovery: discovery/tsconfig.json / compilerOptions
- mcp-server: request-queue.test.ts / answer()
- mcp-server: mcp-server/tsconfig.json / compilerOptions
- report-view: generate-print-assets.mjs / fonts
- test-support: test-support/tsconfig.json / compilerOptions
- analyzer-ai: merge-tiles.test.ts / drafts.ts
- kernel: dedupe.test.ts / dedupe.ts
- pnpm-workspace.yaml: pnpm-workspace.yaml / overrides
- analyzer-rules: analyzer-rules/src/text.ts / sanitizeText()
- core-model: @flawdot/core-model README / parseOrThrow and strict Zod
- core-model: core-model/tsconfig.json / compilerOptions
- scripts: check-fast.mjs / bail()
- ai-provider: ai-provider/test/no-network. / sourceFiles()
- analyzer-ai: analyzer-ai/test/no-network. / API_HOST
- mcp-server: RunRegistry / .cancel()
- storage: sqlite.boundary.test.ts / files()
- test-support: CountingSignal / .abort()
- storage: sqlite.hold-lock.mjs / { DatabaseSync }
- core-model: core-model/test/tiles.test.t / at()
- tsconfig.json: tsconfig.json / files
- ai-provider: record-fixtures.mjs / args

## God Nodes (most connected - your core abstractions)

1. `vitest` - 305 edges
2. `FlawDotError` - 246 edges
3. `AbortSignalLike` - 63 edges
4. `originOf()` - 56 edges
5. `ReportData` - 44 edges
6. `RunId` - 43 edges
7. `Finding` - 38 edges
8. `isFlawDotError()` - 38 edges
9. `ProjectId` - 36 edges
10. `createUrlCapture()` - 35 edges

## Surprising Connections (you probably didn't know these)

- `Verified (axe) vs AI suggestion` --conceptually_related_to--> `ui-visual prompt pack (v3)` [INFERRED]
  README.md → packages/analyzer-ai/packs/ui-visual.md
- `FlawDotError` --calls--> `brokenBrowser()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/cli/test/compose-core-storage.test.ts
- `FlawDotError` --calls--> `brokenBrowser()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/cli/test/compose-core.test.ts
- `FlawDotError` --calls--> `unreachable()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/kernel/test/retry.test.ts
- `FlawDotError` --calls--> `timeout()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/kernel/test/run.failures.test.ts

## Import Cycles

- None detected.

## Hyperedges (group relationships)

- **Three AI analyzer prompt packs** — packages_analyzer_ai_packs_conversion_conversion_pack [EXTRACTED 1.00]
- **AI fulfillers and fake provider sharing one contract** — packages_ai_provider_readme_provider_fulfiller, packages_ai_provider_readme_mcp_fulfiller, packages_ai_provider_readme_fake_provider_fixtures, packages_test_support_readme_contract_suites [EXTRACTED 1.00]
- **Packages in an analysis run** — packages_kernel_readme_execute_run, packages_capture_readme, packages_analyzer_rules_readme, packages_storage_readme [EXTRACTED 1.00]
- **Sealed secrets and logins storage** — packages_storage_readme_secret_store, packages_storage_readme_key_vault, packages_storage_readme_artifact_store [EXTRACTED 1.00]
- **Report view components** — packages_report_view_readme_plate, packages_report_view_readme_legend, packages_report_view_readme_findingcard, packages_report_view_readme_findinglist, packages_report_view_readme_scores [EXTRACTED 1.00]
- **AI analyzer prompt packs sharing scope, confidence and injection rules** — packages_analyzer_ai_packs_ui_visual, packages_analyzer_ai_packs_ux_usability, packages_analyzer_ai_packs_prompt_injection_defense, packages_analyzer_ai_packs_confidence_scale [INFERRED 0.85]
- **Adapters of core-model ports** — packages_capture_readme, packages_storage_readme [INFERRED 0.85]
- **Shared circle drawing across PNG, screen and print** — packages_annotation_readme_rendermarkssvg, packages_report_view_readme_plate, packages_report_view_readme_print [INFERRED 0.85]

## Communities (151 total, 5 thin omitted)

### Community 0 - "storage: ref_node_fs / ref_node_path"

Cohesion: 0.04
Nodes (43): LIMITS, SCRIPT, SCRIPT, node(), Options, quick(), SCRIPT, sleep() (+35 more)

### Community 1 - "discovery: find-pages.test.ts / find-pages-rendered.test.ts"

Cohesion: 0.07
Nodes (54): DiscoverOptions, findPages(), FindPagesOptions, at(), drawn(), OPTIONS, ROUTES, SHELL (+46 more)

### Community 2 - "discovery: AbortSignalLike / find-pages.ts"

Cohesion: 0.07
Nodes (64): DiscoveryNote, AbortSignalLike, crawl(), CrawlInput, CrawlResult, concatenate(), createFetchHttpClient(), FetchHttpOptions (+56 more)

### Community 3 - "exporters: ReportData / markdown.test.ts"

Cohesion: 0.07
Nodes (50): ExportOptions, SkippedPage, ReportData, hashOf(), hostSlug(), markdownName(), pdfName(), pngName() (+42 more)

### Community 4 - "kernel: kernel/test/support/fakes.ts / makeKernel()"

Cohesion: 0.09
Nodes (44): AnnotatorCapture, namesOfFindings(), empty, tiled(), ux, conversion, plan(), tiledInput() (+36 more)

### Community 5 - "storage: db.ts / sqlite/storage.ts"

Cohesion: 0.07
Nodes (46): Settings, createSettingsRepository(), SettingsStorage, mergeSettings(), checkStored(), { DatabaseSync: Database }, makePrivate(), openDatabase() (+38 more)

### Community 6 - "storage: storage/src/index.ts / create.ts"

Cohesion: 0.07
Nodes (45): SecretStore, createInMemorySecretStore(), API_KEY_MAX_LENGTH, assertApiKey(), connect(), createSecretStore(), fileFirst(), KeyringModule (+37 more)

### Community 7 - "mcp-server: connect.ts / connect()"

Cohesion: 0.07
Nodes (28): createMcpServer(), start(), LOCAL, SHOP, start(), PROJECT, start(), start() (+20 more)

### Community 8 - "report-view: markdown-render.ts / model/index.ts"

Cohesion: 0.10
Nodes (37): ReportFinding, appendixLines(), entriesOf(), Entry, entryLines(), pageLines(), pageScores(), renderMarkdown() (+29 more)

### Community 9 - "storage: src/artifact-store.ts / createDirectoryArtifactStore"

Cohesion: 0.07
Nodes (42): KeyVault, ArtifactStoreOptions, checkCase(), checkName(), createDirectoryArtifactStore(), ownLogin(), plainOf(), sealAgain() (+34 more)

### Community 10 - "report-view: print-render.test.tsx / print-layout.browser.test.ts"

Cohesion: 0.07
Nodes (38): labelsFor(), stripForPrint(), stripPage(), escapeHtml(), PrintOptions, renderPrintHtml(), ai(), Level (+30 more)

### Community 11 - "storage: secrets.support.ts / secrets.create.test.ts"

Cohesion: 0.07
Nodes (33): child, newFolder, Said, createMemoryKeyVault(), SecretStoreInternals, KeyVaultInternals, newFolder, setup() (+25 more)

### Community 12 - "core-model: RunId / core-model/src/ports.ts"

Cohesion: 0.09
Nodes (25): Project, Run, ViewportName, FindingState, FindingId, ProjectId, RunId, FindingRepository (+17 more)

### Community 13 - "mcp-server: progress.test.ts / login-wait.test.ts"

Cohesion: 0.07
Nodes (27): ProgressEvent, defaultSettings(), started(), createDiscoveryMemory(), createLoginRegistry(), LoginOutcome, LoginRegistry, PendingLogin (+19 more)

### Community 14 - "capture: capture.ts / createUrlCapture()"

Cohesion: 0.07
Nodes (30): CAPTURE_TIMEOUT_MS, createUrlCapture(), SettleInput, DocumentWatch, NO_DOCUMENT, Pending, watchDocuments(), FrameWatch (+22 more)

### Community 15 - "kernel: src/fixtures.ts / runId()"

Cohesion: 0.10
Nodes (33): hostilePage(), compare(), found(), ignored(), page(), runOf(), templateOf(), onElement() (+25 more)

### Community 16 - "capture: frames.ts / frames.test.ts"

Cohesion: 0.09
Nodes (39): childOrigin(), childRegion(), childScale(), intersects(), overlap(), placeElements(), Point, Region (+31 more)

### Community 17 - "mcp-server: result.ts / tool.ts"

Cohesion: 0.09
Nodes (33): DroppedFinding, @modelcontextprotocol/server, ConfirmDeps, createConfirm(), ElicitRequest, ElicitResponse, allCapturesFailed(), describeProgress() (+25 more)

### Community 18 - "kernel: steps.ts / task.ts"

Cohesion: 0.07
Nodes (29): FlawDotErrorShape, AiAnalyzerResult, analyzeWithAi(), isNotApplicable(), AiSession, toErrorShape(), RedrawFailure, Limit (+21 more)

### Community 19 - "capture: @flawdot/capture / @flawdot/storage"

Cohesion: 0.06
Nodes (43): @flawdot/analyzer-rules, axe-core run on live page, Placing axe elements on capture marks (markForBox), @flawdot/capture, Capture error codes (LOGIN_REQUIRED, UNREACHABLE, TIMEOUT), Iframe reading (|> selectors), LivePage and boxOf, createLoginSession (manual login) (+35 more)

### Community 20 - "mcp-server: mcp-server/src/format.ts / plain"

Cohesion: 0.10
Nodes (38): cleanText(), flattenText(), formatNumbers(), quoteText(), selectorTail(), FindingQuery, findProblem(), FoundProblem (+30 more)

### Community 21 - "test-support: test-support/src/index.ts / src/harness.ts"

Cohesion: 0.11
Nodes (29): AI_TIERS, parseAiResponse(), createInMemoryStorage(), create(), AiFulfillerFactory, AiFulfillerFixture, runAiFulfillerContract(), AiProviderFactory (+21 more)

### Community 22 - "kernel: kernel/src/report.ts / finding-state.ts"

Cohesion: 0.09
Nodes (23): compareRuns(), groupByFingerprint(), lookedAt(), scopeOf(), renumberAndRedraw(), setFindingState(), DEFAULT_HISTORY_LIMIT, loadHistory() (+15 more)

### Community 23 - "discovery: skeleton.ts / templates.ts"

Cohesion: 0.09
Nodes (34): rank(), inspectTemplates(), add(), declaredLanguages(), languageCode(), languageForms(), MAX_LANGUAGES, isId() (+26 more)

### Community 24 - "discovery: src/discover.ts / find-pages-more-links.test.t"

Cohesion: 0.08
Nodes (26): never(), RenderedLinks, RenderedPage, createUrlDiscovery(), Option, createRenderSession(), loginNote(), RENDER_PAGE_CAP (+18 more)

### Community 25 - "report-view: browser.ts / finding-list.test.tsx"

Cohesion: 0.07
Nodes (27): imageOf(), layoutPlate(), Plate(), en, ai1, ai2, ai3, en (+19 more)

### Community 26 - "report-view: compilerOptions / cli/tsconfig.json"

Cohesion: 0.05
Nodes (39): compilerOptions, outDir, resolveJsonModule, rootDir, types, extends, include, references (+31 more)

### Community 27 - "discovery: markup.ts / scanTags()"

Cohesion: 0.08
Nodes (29): extractLinks(), MAX_LINKS_PER_PAGE, resolve(), runsScript(), decodeEntities(), findCode(), indexOfClosing(), isLetter() (+21 more)

### Community 28 - "capture: src/rendered-links.ts / isFlawDotError()"

Cohesion: 0.09
Nodes (24): Deadline, deadlineSignal(), createGuard(), within(), openClosedDetails(), readRenderedPage(), RenderedPageLimits, RenderedPageReport (+16 more)

### Community 29 - "capture: Capture / capture-kit.ts"

Cohesion: 0.10
Nodes (24): kit, kit, kit, Visit, kit, Measured, BOXES, kit (+16 more)

### Community 30 - "mcp-server: format-site.ts / cancel.ts"

Cohesion: 0.11
Nodes (35): describeStarted(), plural(), BAND_TEXT, describeAlreadyOver(), describeCancel(), describeClosedOrphan(), describeDiscovery(), describeEstimate() (+27 more)

### Community 31 - "cli: cli/package.json / devDependencies"

Cohesion: 0.06
Nodes (40): @flawdot/capture, bin, flawdot, dependencies, @napi-rs/keyring@2.1.2, playwright-core@1.65.1, sharp@0.35.5, devDependencies (+32 more)

### Community 32 - "report-view: labels/index.ts / Labels"

Cohesion: 0.11
Nodes (26): ReportPage, CopiedPicture, FindingCardProps, FindingList(), FindingListProps, KEYS_TO_MOVE, FocusStep, moveFocus() (+18 more)

### Community 33 - "ai-provider: fixture-file.ts / ai-provider/src/index.ts"

Cohesion: 0.13
Nodes (30): createFakeProvider(), load(), FakeProviderOptions, asRecord(), broken(), FakeFixture, FakeStep, fixtureExists() (+22 more)

### Community 34 - "report-view: PrintSection.tsx / slices.ts"

Cohesion: 0.10
Nodes (27): PlateLayout, Legend(), CONTENT_WIDTH_PX, discOf(), displayWidthOf(), extentOf(), marksIn(), MIN_CUT_FRACTION (+19 more)

### Community 35 - "mcp-server: core-model/src/index.ts / discoveries.ts"

Cohesion: 0.09
Nodes (14): canonicalAddress(), routeOf(), DiscoveryResult, DiscoveryMemory, DiscoveryMemoryOptions, keyOf(), notFound(), pagesOf() (+6 more)

### Community 36 - "core-model: session.ts / SessionState"

Cohesion: 0.09
Nodes (25): LoginSessionDeps, RenderedLinksDeps, loginForSite(), ArtifactStore, bare(), cookieReaches(), cookieSchema, hasSessionContent() (+17 more)

### Community 37 - "kernel: kernel/package.json / @flawdot/core-model"

Cohesion: 0.07
Nodes (34): @types/node@24.19.2, @flawdot/core-model@workspace:_, @flawdot/test-support@workspace:_, @types/node@24.19.2, dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/storage@workspace:_ (+26 more)

### Community 38 - "annotation: layout.ts / layout.test.ts"

Cohesion: 0.09
Nodes (34): distanceToRect(), distanceToSegment(), LayoutImage, Point, Rect, Arrow, byNumber(), Candidate (+26 more)

### Community 39 - "capture: capture/src/login.ts / capture/src/index.ts"

Cohesion: 0.11
Nodes (23): BrowserProvider, LAUNCH_FAILED, withContext(), readSessionStorage(), reportSessionStorage(), restoreSessionStorage(), createLoginSession(), launchVisibleChromium() (+15 more)

### Community 40 - "kernel: flawdot.ts / kernel/src/index.ts"

Cohesion: 0.09
Nodes (16): AnalysisPlan, RunSummary, SetFindingStateInput, cancelRun(), CancelRunOutcome, createEventChannel(), EventChannel, SetFindingStateResult (+8 more)

### Community 41 - "core-model: scoring.ts / scoring.test.ts"

Cohesion: 0.09
Nodes (29): aiTierSchema, findingSchema, Band, band(), bandSchema, categoryPenalty(), categoryScore(), CategoryWeights (+21 more)

### Community 42 - "analyzer-rules: catalog.ts / adapter-language.test.ts"

Cohesion: 0.08
Nodes (25): AXE_TAGS, axeEntrySchema, axeItalianTexts(), CatalogSources, createRuleCatalog(), emptyCatalog, LANGUAGES, ownFileSchema (+17 more)

### Community 43 - "kernel: run.ts / retry.ts"

Cohesion: 0.15
Nodes (28): CaptureOutcome, RunStatus, Clock, CancelRunDeps, FindingStateDeps, DEFAULT_LIVENESS, isOrphan(), Liveness (+20 more)

### Community 44 - ".github: security.yml / steps"

Cohesion: 0.07
Nodes (33): concurrency, cancel-in-progress, group, name, runs-on, steps, timeout-minutes, jobs (+25 more)

### Community 45 - "analyzer-rules: adapter.ts / analyzer.ts"

Cohesion: 0.12
Nodes (28): axeOffenders(), axeResultsToDrafts(), byPosition(), ConvertDeps, draftFor(), firstText(), isDocumentRoot(), NODES_LOOKED_AT_MAX (+20 more)

### Community 46 - "core-model: zod / core-model/src/errors.ts"

Cohesion: 0.09
Nodes (22): ERROR_CODES, FlawDotErrorCode, flawDotErrorCodeSchema, FlawDotErrorOptions, flawDotErrorShapeSchema, RETRYABLE_BY_DEFAULT, findingDraftSchema, principleSchema (+14 more)

### Community 47 - "capture: stabilize.ts / stabilize.test.ts"

Cohesion: 0.11
Nodes (21): BANNER_RULES, BannerRules, hidingStyleFor(), applyStyle(), HideBannersArgument, hideConsentBanners(), collectCandidates(), LazyArgument (+13 more)

### Community 48 - "report-view: report-view/package.json / devDependencies"

Cohesion: 0.07
Nodes (32): @flawdot/annotation@workspace:_, @flawdot/annotation, dependencies, @flawdot/annotation@workspace:_, @flawdot/core-model@workspace:*, react@19.3.1, react-dom@19.3.1, devDependencies (+24 more)

### Community 49 - "core-model: domain.ts / core-model/src/report.ts"

Cohesion: 0.11
Nodes (28): aiModeSchema, boxSchema, captureOutcomeSchema, captureSchema, CATEGORIES, categorySchema, ELEMENT_NAME_MAX, elementSchema (+20 more)

### Community 50 - ".github: steps / check"

Cohesion: 0.06
Nodes (31): name, runs-on, steps, strategy, timeout-minutes, concurrency, cancel-in-progress, group (+23 more)

### Community 51 - "annotation: annotator.test.ts / golden.test.ts"

Cohesion: 0.11
Nodes (26): createSharpAnnotator(), annotate(), folder, edges, folder, PAGE_BLOCKS, Scene, capture() (+18 more)

### Community 52 - "core-model: finding.ts / finding.test.ts"

Cohesion: 0.09
Nodes (28): Comparison, COMPARISONS, comparisonSchema, FindingContext, FindingStateChange, findingStateSchema, fingerprint(), FingerprintInput (+20 more)

### Community 53 - "package.json: package.json / scripts"

Cohesion: 0.08
Nodes (30): devDependencies, oxlint@1.94.0, oxlint-tsgolint@7.0.2007, prettier@3.10.1, typescript@7.0.2, vitest@5.1.0, @vitest/coverage-v8@5.1.0, engines (+22 more)

### Community 54 - "capture: capture/test/support/fixture / capture-navigation.browser.t"

Cohesion: 0.11
Nodes (20): harness, harness, closedPort(), CONTENT_TYPES, contentTypeOf(), DOWNLOAD_PATH, flipPath(), HANG_PATH (+12 more)

### Community 55 - "cli: compose-core.ts / system.ts"

Cohesion: 0.08
Nodes (4): KernelOptions, createIdGenerator(), systemClock, timePart()

### Community 56 - "capture: capture/test/support/fakes.t / capture/test/support/harness"

Cohesion: 0.12
Nodes (21): harness, LEVELS, createChromiumProvider(), UrlCaptureDeps, FrameLimits, harness, mobileSharp, BOXES (+13 more)

### Community 57 - "core-model: test/fixtures.ts / ids.ts"

Cohesion: 0.11
Nodes (21): runSummarySchema, runStatusSchema, pageStep, Phase, PHASES, phaseSchema, progressEventSchema, findingIdSchema (+13 more)

### Community 58 - "mcp-server: support/report.ts / set-finding-state.test.ts"

Cohesion: 0.14
Nodes (19): ruleGroupSchema, describeReport(), PREVIOUS, withComparison(), textOfPage(), FP, FP_A, FP_B (+11 more)

### Community 59 - "kernel: FlawDotError / ai-session.ts"

Cohesion: 0.11
Nodes (13): FlawDotError, AI_CLOSED_MESSAGE, AI_MAX_CONCURRENT, AI_MAX_TASKS_PER_PAGE, AI_MAX_TASKS_PER_RUN, AiVerdict, createAiSession(), DEFAULT_AI_CAPS (+5 more)

### Community 60 - "analyzer-ai: @flawdot/ai-provider / ui-visual prompt pack (v3)"

Cohesion: 0.08
Nodes (28): @flawdot/ai-provider, FakeProvider and fixtures (hash-keyed answer/error/sequence), Rules every fulfiller follows (errors thrown, no retry for AI_AUTH), McpFulfiller (subscription, queue, timeout), N1 no-network constraint, ProviderFulfiller (byok, retries), recordFixtures (spends API money, manual), Confidence scale (MIN_CONFIDENCE placeholders) (+20 more)

### Community 61 - "storage: extract-glyphs.mjs / secret-store.child.mjs"

Cohesion: 0.09
Nodes (19): bytes, characters, digitCell, digitHeight, font, [fontPath, toolFolder], glyphs, lines (+11 more)

### Community 62 - "capture: navigation.ts / checkArrival()"

Cohesion: 0.16
Nodes (20): countDeclaredLanguages(), countLoginPasswordFields(), countModalPasswordFields(), ArrivalPage, ArrivalResponse, checkArrival(), checkLoginOverPage(), differingLanguagePrefixes() (+12 more)

### Community 63 - "kernel: vitest / cancel-run.test.ts"

Cohesion: 0.10
Nodes (14): closedWithLateFinding(), FAST, hangs(), orphanRun(), runInOneProcess(), twoPages(), opts, result (+6 more)

### Community 64 - "ai-provider: sampleAiRequest() / helpers.ts"

Cohesion: 0.15
Nodes (16): DEFAULT_MCP_TIMEOUT_MS, folder(), answer, busy, answer, folder(), folderWithAnswer(), makeTempDir() (+8 more)

### Community 65 - "analyzer-rules: analyzer-rules/package.json / dependencies"

Cohesion: 0.09
Nodes (26): dependencies, axe-core@4.14.1, @axe-core/playwright@4.14.0, @flawdot/core-model@workspace:_, playwright-core@1.65.1, zod@4.6.7, devDependencies, @flawdot/capture@workspace:_ (+18 more)

### Community 66 - "analyzer-rules: axe-results.ts / parseAxeResults()"

Cohesion: 0.14
Nodes (19): checkSchema, checksOf(), impactSchema, isRecord(), needsReviewOf(), nodeOf(), parseAxeResults(), ParsedCheck (+11 more)

### Community 67 - "capture: raw.ts / raw.test.ts"

Cohesion: 0.15
Nodes (22): cutText(), FRAMES_LISTED_MAX, isNumber(), isRecord(), isScale(), isTextOrNull(), KINDS, NAME_RAW_MAX (+14 more)

### Community 68 - "report-view: report-view/test/support/fix / exporters/test/support/fixtu"

Cohesion: 0.12
Nodes (11): reportDataSchema, reportPageSchema, FindingOptions, PAGE_URL, ulid(), AppendixFacts, appendixFacts(), ascending() (+3 more)

### Community 69 - "analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t"

Cohesion: 0.11
Nodes (17): analyze(), analyzed, harness, RECT_OF, rectsOf(), FixtureServer, ROOT, startFixtureServer() (+9 more)

### Community 70 - "core-model: Finding / numbering.test.ts"

Cohesion: 0.13
Nodes (21): Severity, Finding, FindingDraft, MarkId, compare(), compareEntries(), Entry, getOrCreate() (+13 more)

### Community 71 - "core-model: analysis.ts / singlePagePlan()"

Cohesion: 0.13
Nodes (17): analysisPlanSchema, count, hasNoDuplicates(), pagesPlan(), pageTemplate(), setFindingStateInputSchema, singlePagePlan(), pathOf() (+9 more)

### Community 72 - "analyzer-ai: parse-pack.ts / parsePackMarkdown()"

Cohesion: 0.15
Nodes (19): entries, OUTPUT, PACKS, RuleKeySpec, CATEGORY_OF, fail(), FRONT_KEYS, normalizeSource() (+11 more)

### Community 73 - "analyzer-ai: src/pack.ts / build-requests.ts"

Cohesion: 0.19
Nodes (15): buildRequests(), planTiles(), requestIdFor(), TilePlan, createAiAnalyzer(), ADR-0001, LANGUAGE_NAMES, promptVersion() (+7 more)

### Community 74 - "analyzer-rules: evidence.ts / dataOf()"

Cohesion: 0.15
Nodes (22): allowedAttrData, attributeNotAllowed(), contrast(), contrastData, dataOf(), decimal(), Extractor, EXTRACTORS (+14 more)

### Community 75 - "capture: originOf() / navigation-errors.ts"

Cohesion: 0.21
Nodes (19): settleAndRead(), cannotOpen(), CapturePhase, isCertificateProblem(), isDownload(), isNetworkFailure(), isTimeout(), keepsMoving() (+11 more)

### Community 76 - "mcp-server: mcp-server/package.json / dependencies"

Cohesion: 0.11
Nodes (22): @flawdot/kernel@workspace:_, dependencies, @flawdot/core-model@workspace:_, @flawdot/kernel@workspace:_, @modelcontextprotocol/server@2.4.0, zod@4.6.7, devDependencies, @flawdot/test-support@workspace:_ (+14 more)

### Community 77 - "ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts"

Cohesion: 0.18
Nodes (15): cancelled(), raceAbort(), RaceOptions, Sleep, sleep(), onAbort(), throwIfAborted(), timedOut() (+7 more)

### Community 78 - "report-view: @flawdot/report-view / renderMarksSvg / renderMarks"

Cohesion: 0.10
Nodes (22): @flawdot/annotation/browser entry, Atkinson Bold glyph outlines (no font, no text), layoutMarks (45/90 degree arrow placement), Annotation legend placement, renderMarksSvg / renderMarksBody, createMarkdownExporter, createPdfExporter, createPngExporter (+14 more)

### Community 79 - "exporters: exporters/package.json / @flawdot/storage"

Cohesion: 0.11
Nodes (21): @flawdot/storage@workspace:_, dependencies, @flawdot/core-model@workspace:_, @flawdot/report-view@workspace:_, playwright-core@1.65.1, devDependencies, @flawdot/storage@workspace:_, markdown-it@14.1.0 (+13 more)

### Community 80 - "core-model: contracts.test.ts / AiFulfiller"

Cohesion: 0.13
Nodes (15): AiMode, AiFulfiller, AnalyzerPlugin, InputPlugin, RuleAnalyzer, Annotator, IdGenerator, context (+7 more)

### Community 81 - "discovery: fetch-http.test.ts / fetch-http-gzip.test.ts"

Cohesion: 0.14
Nodes (12): answering(), open, serve(), open, serve(), failure(), listenOnSafePort(), UNSAFE_PORTS (+4 more)

### Community 82 - "analyzer-rules: adapter.test.ts / analyzer.test.ts"

Cohesion: 0.12
Nodes (12): ParsedAxeResults, ParsedViolation, convert(), deps, deps, fakePage, neverAborted, box() (+4 more)

### Community 83 - "capture: login.browser.test.ts / login-storage.browser.test.t"

Cohesion: 0.12
Nodes (8): cookie(), harness, stateOf(), database, harness, LOGIN_SET_PATH, PRIVATE_PATH, SESSION_SENTINEL

### Community 84 - "capture: set-of-marks.ts / set-of-marks-cut.test.ts"

Cohesion: 0.16
Nodes (14): byDocument(), byPriority(), byReadingOrder(), cleanName(), dropOutsideCut(), hasUsableBox(), isUsable(), KIND_PRIORITY (+6 more)

### Community 85 - "core-model: plugins.ts / ai-request.ts"

Cohesion: 0.15
Nodes (17): ADR-0001, AI_MODEL_LABEL, byRank(), DroppedReason, normalizeRuleKey(), selectFindings(), ToDraftsOptions, Category (+9 more)

### Community 86 - "analyzer-ai: analyzer-ai/package.json / devDependencies"

Cohesion: 0.12
Nodes (19): dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/ai-provider@workspace:_, @flawdot/test-support@workspace:*, @types/node@24.19.2, exports, @flawdot/ai-provider (+11 more)

### Community 87 - "cli: run-mcp.test.ts / support/io.ts"

Cohesion: 0.15
Nodes (6): fakeCore(), forever(), FakeIo, INITIALIZE, INITIALIZED, rpc()

### Community 88 - "scripts: check-task.mjs / bail()"

Cohesion: 0.12
Nodes (12): bail(), defaultPhases(), limits, limitsFile, onCi, phasesFile, pnpm(), readJson() (+4 more)

### Community 89 - "annotation: legend.ts / glyphs.ts"

Cohesion: 0.20
Nodes (10): charactersOf(), glyphOf(), layoutNumeral(), layoutText(), PlacedGlyph, PlacedText, LegendItem, LegendOptions (+2 more)

### Community 90 - "cli: main.ts / src/io.ts"

Cohesion: 0.20
Nodes (8): checkNode(), resolveHome(), tooOld, Io, systemIo(), main(), parse(), USAGE

### Community 91 - "mcp-server: request-queue.ts / mcp-server/src/ports.ts"

Cohesion: 0.16
Nodes (10): droppedInAnswer(), ExporterPlugin, ImageReader, McpServerDeps, ToolImage, RecordOutcome, RequestInbox, RequestQueue (+2 more)

### Community 92 - "capture: capture/package.json / playwright-core"

Cohesion: 0.13
Nodes (17): dependencies, @flawdot/core-model@workspace:*, playwright-core@1.65.1, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, playwright-core (+9 more)

### Community 93 - "cli: compose-core-storage.test.ts / compose-core.test.ts"

Cohesion: 0.16
Nodes (15): composeCore(), CoreOptions, brokenBrowser(), compose(), opened, plan, brokenBrowser(), composeCore() (+7 more)

### Community 94 - "tsconfig.base.json: compilerOptions / tsconfig.base.json"

Cohesion: 0.11
Nodes (17): compilerOptions, composite, declaration, exactOptionalPropertyTypes, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 95 - "ai-provider: ai-provider/package.json / devDependencies"

Cohesion: 0.14
Nodes (16): dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/test-support@workspace:_, @types/node@24.19.2, exports, @flawdot/core-model, @flawdot/test-support (+8 more)

### Community 96 - "cli: discovery-store.ts / discovery-store.test.ts"

Cohesion: 0.17
Nodes (11): createDiscoveryStore(), DISCOVERY_MAX_AGE_MS, DISCOVERY_MAX_BYTES, DISCOVERY_MAX_PAGES, DiscoveryStoreOptions, nameOf(), folders, PAGES (+3 more)

### Community 97 - "core-model: ai-request.test.ts / capture-limits.test.ts"

Cohesion: 0.12
Nodes (9): captureTruncationSchema, tileSchema, AnswerFinding, capture, elements, options, GOOD_TILES, capture (+1 more)

### Community 98 - "annotation: annotator.ts / theme.ts"

Cohesion: 0.24
Nodes (6): SharpAnnotatorDeps, ShrinkLimits, shrinkPng(), ShrunkPng, DEFAULT_THEME, MarkTheme

### Community 99 - "annotation: annotation/test/support/buil / finding()"

Cohesion: 0.18
Nodes (13): IMAGE, links(), pageFindings(), scenes(), BoxTuple, finding(), FindingOptions, PAGE_URL (+5 more)

### Community 100 - "cli: compose-mcp.ts / run-mcp.ts"

Cohesion: 0.18
Nodes (5): CoreGraph, composeMcp(), McpOptions, describe(), runMcp()

### Community 101 - "annotation: annotation/package.json / dependencies"

Cohesion: 0.14
Nodes (14): dependencies, @flawdot/core-model@workspace:*, sharp@0.35.5, devDependencies, exports, ./browser, sharp, name (+6 more)

### Community 102 - "annotation: svg.ts / renderMarksBody()"

Cohesion: 0.32
Nodes (14): Annotation, PlacedLegend, arrow(), bracketPath(), brackets(), disc(), inkLine(), legendOf() (+6 more)

### Community 103 - "kernel: ai-limits.test.ts / report-ai.test.ts"

Cohesion: 0.20
Nodes (11): analyzers(), empty, pages(), plan(), url(), answerWith(), reportOf(), tiled() (+3 more)

### Community 104 - "scripts: diff-coverage.mjs / addLine()"

Cohesion: 0.13
Nodes (9): baseArg, changed, lcov, lcovPath, MIN, misses, top, tracked (+1 more)

### Community 105 - "kernel: AiAnalysisRequest / ai-analysis.test.ts"

Cohesion: 0.16
Nodes (10): RecordOptions, AiAnalysisRequest, AiFulfillment, Candidate, AiAnalysisResponse, analyzer(), Ask, fulfillment() (+2 more)

### Community 106 - "analyzer-ai: analyzers.ts / analyzers.test.ts"

Cohesion: 0.31
Nodes (9): aiAnalyzers, conversionAnalyzer, packById(), uiVisualAnalyzer, uxUsabilityAnalyzer, Expected, EXPECTED, AiAnalyzerId (+1 more)

### Community 107 - "capture: ref_playwright_core / marked.test.ts"

Cohesion: 0.21
Nodes (9): readAriaSnapshot(), timeouts, element(), fakePage(), input(), Script, pngBytes(), rejectionOf() (+1 more)

### Community 108 - "core-model: core-model/src/estimate.ts / estimate.test.ts"

Cohesion: 0.21
Nodes (11): count(), ESTIMATE, estimateRun(), RunEstimate, accurate, economy, none, subscription (+3 more)

### Community 109 - "discovery: discovery/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 110 - "test-support: test-support/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 111 - "analyzer-rules: principle.ts / analyzer-rules/src/index.ts"

Cohesion: 0.27
Nodes (9): BEST_PRACTICE_LABEL, byNumber(), criteriaFromTags(), PLAIN_RULE_LABEL, principleFor(), NAMES, WCAG_CRITERIA, WcagCriteriaTable (+1 more)

### Community 112 - "core-model: core-model/package.json / dependencies"

Cohesion: 0.18
Nodes (12): dependencies, tldts@7.6.6, zod@4.6.7, exports, tldts, zod, name, private (+4 more)

### Community 113 - ".oxlintrc.json: .oxlintrc.json / rules"

Cohesion: 0.17
Nodes (11): categories, correctness, ignorePatterns, options, typeAware, overrides, plugins, rules (+3 more)

### Community 114 - "analyzer-ai: run-analyzer.ts / createProviderFulfiller()"

Cohesion: 0.27
Nodes (7): checked(), createProviderFulfiller(), ANSWERS, finding(), runAnalyzer(), toDrafts(), draftsOfTiles()

### Community 115 - "capture: src/measure-path.ts / boxOfPath()"

Cohesion: 0.33
Nodes (9): ElementRect, findElement(), rectOf(), boxOfPath(), isNumber(), isPath(), isSelector(), readRect() (+1 more)

### Community 116 - "test-support: compose.browser.test.ts / ref_node_http"

Cohesion: 0.21
Nodes (6): Block, Called, isUnsafePort(), listenOnSafePort(), UNSAFE_PORTS, servers

### Community 117 - "core-model: Element / marks.ts"

Cohesion: 0.24
Nodes (8): Element, BOX_TOLERANCE_PX, contains(), isOnPage(), Marked, markForBox(), pick(), sameBox()

### Community 118 - "core-model: sha256.ts / sha256Hex()"

Cohesion: 0.27
Nodes (9): at(), fractionalBits(), INITIAL_HASH, padded(), PRIMES, rotateRight(), ROUND_CONSTANTS, sha256Hex() (+1 more)

### Community 119 - "analyzer-ai: PromptPack / pack-sync.test.ts"

Cohesion: 0.24
Nodes (8): GENERATED_PACKS, GeneratedPack, PromptPack, files, PACKS, RELEASED, schemaSha256, AI_RESPONSE_JSON_SCHEMA

### Community 120 - "analyzer-rules: severity.ts / severity.test.ts"

Cohesion: 0.33
Nodes (8): AxeImpact, BEST_PRACTICE_TAG, SEVERITY_OF_IMPACT, SEVERITY_OF_RULE, SeverityInput, severityOf(), of(), severityOf()

### Community 121 - "capture: capture-marked.browser.test. / capture/src/png.ts"

Cohesion: 0.27
Nodes (6): IHDR, pngSize(), SIGNATURE, harness, sizeOf(), SIGNATURE

### Community 122 - "core-model: element-path.ts / parseSelectorPath()"

Cohesion: 0.40
Nodes (8): formatSelectorPath(), mapSelectorPath(), parseSelectorPath(), PieceRole, SELECTOR_FRAME_SEPARATOR, SELECTOR_PATH_STEPS_MAX, SELECTOR_SHADOW_SEPARATOR, split()

### Community 123 - "scripts: bench-gate.mjs / bail()"

Cohesion: 0.22
Nodes (7): bail(), ids, limits, limitsFile, readJson(), resultsFolder, rows

### Community 124 - "scripts: floor-guard.mjs / scan()"

Cohesion: 0.27
Nodes (9): APPROVED_OSV_CONFIG, argBase, bail(), findings, flag(), git(), scan(), top (+1 more)

### Community 125 - "ai-provider: ai-provider/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 126 - "analyzer-ai: analyzer-ai/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 127 - "analyzer-rules: analyzer-rules/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 128 - "annotation: annotation/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 129 - "capture: capture/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 130 - "discovery: discovery/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 131 - "mcp-server: request-queue.test.ts / answer()"

Cohesion: 0.25
Nodes (6): answer(), finding(), R1, R2, request(), never()

### Community 132 - "mcp-server: mcp-server/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 133 - "report-view: generate-print-assets.mjs / fonts"

Cohesion: 0.25
Nodes (8): body, css, EXPECTED_SHA256, fonts, fontsource, header, OUTPUT, unicodeRange()

### Community 134 - "test-support: test-support/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 135 - "analyzer-ai: merge-tiles.test.ts / drafts.ts"

Cohesion: 0.36
Nodes (4): identityOf(), mergeTileDrafts(), draft(), DraftOptions

### Community 136 - "kernel: dedupe.test.ts / dedupe.ts"

Cohesion: 0.39
Nodes (5): AI_AXE_EQUIVALENTS, dedupeAiAgainstRules(), ai(), element(), rule()

### Community 137 - "pnpm-workspace.yaml: pnpm-workspace.yaml / overrides"

Cohesion: 0.25
Nodes (7): blockExoticSubdeps, minimumReleaseAge, minimumReleaseAgeExclude, overrides, cross-spawn, packages, trustPolicy

### Community 138 - "analyzer-rules: analyzer-rules/src/text.ts / sanitizeText()"

Cohesion: 0.48
Nodes (5): cutTo(), INVISIBLE_RANGES, isInvisible(), sanitizeText(), withoutInvisible()

### Community 139 - "core-model: @flawdot/core-model README / parseOrThrow and strict Zod "

Cohesion: 0.29
Nodes (6): @flawdot/core-model README, Finding fingerprint (template based), numberFindings and markForBox, Ports and plugin interfaces, Score formula 100*e^(-penalty/40), toDrafts (AI response to finding drafts)

### Community 140 - "core-model: core-model/tsconfig.json / compilerOptions"

Cohesion: 0.29
Nodes (6): compilerOptions, outDir, rootDir, extends, include, ../../tsconfig.base.json

### Community 141 - "scripts: check-fast.mjs / bail()"

Cohesion: 0.33
Nodes (4): at, bail(), failed, pnpm()

### Community 142 - "ai-provider: ai-provider/test/no-network. / sourceFiles()"

Cohesion: 0.33
Nodes (5): API_HOST, KEY_START, packageRoot, SDK, sourceFiles()

### Community 143 - "analyzer-ai: analyzer-ai/test/no-network. / API_HOST"

Cohesion: 0.33
Nodes (5): API_HOST, KEY_START, SDK, sourceFiles, src

### Community 145 - "storage: sqlite.boundary.test.ts / files()"

Cohesion: 0.40
Nodes (5): allowed(), files(), mine(), packages, root

### Community 147 - "storage: sqlite.hold-lock.mjs / { DatabaseSync }"

Cohesion: 0.40
Nodes (3): { DatabaseSync }, db, [file, begin, holdMs, sql]

## Ambiguous Edges - Review These

- `createSecretStore (keyring or file)` → `@flawdot/mcp-server` [AMBIGUOUS]
  packages/storage/README.md · relation: conceptually_related_to

## Knowledge Gaps

- **58 isolated node(s):** `ADR-0001`, `ADR-0001`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` (+53 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1359 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `kernel: vitest / cancel-run.test.ts` to `storage: ref_node_fs / ref_node_path`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `discovery: AbortSignalLike / find-pages.ts`, `exporters: ReportData / markdown.test.ts`, `kernel: kernel/test/support/fakes.ts / makeKernel()`, `storage: db.ts / sqlite/storage.ts`, `storage: storage/src/index.ts / create.ts`, `mcp-server: connect.ts / connect()`, `report-view: markdown-render.ts / model/index.ts`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `report-view: print-render.test.tsx / print-layout.browser.test.ts`, `storage: secrets.support.ts / secrets.create.test.ts`, `mcp-server: progress.test.ts / login-wait.test.ts`, `capture: capture.ts / createUrlCapture()`, `kernel: src/fixtures.ts / runId()`, `capture: frames.ts / frames.test.ts`, `mcp-server: result.ts / tool.ts`, `kernel: steps.ts / task.ts`, `mcp-server: mcp-server/src/format.ts / plain`, `test-support: test-support/src/index.ts / src/harness.ts`, `kernel: kernel/src/report.ts / finding-state.ts`, `discovery: skeleton.ts / templates.ts`, `discovery: src/discover.ts / find-pages-more-links.test.t`, `report-view: browser.ts / finding-list.test.tsx`, `discovery: markup.ts / scanTags()`, `capture: src/rendered-links.ts / isFlawDotError()`, `capture: Capture / capture-kit.ts`, `report-view: labels/index.ts / Labels`, `ai-provider: fixture-file.ts / ai-provider/src/index.ts`, `report-view: PrintSection.tsx / slices.ts`, `mcp-server: core-model/src/index.ts / discoveries.ts`, `core-model: session.ts / SessionState`, `annotation: layout.ts / layout.test.ts`, `capture: capture/src/login.ts / capture/src/index.ts`, `core-model: scoring.ts / scoring.test.ts`, `analyzer-rules: catalog.ts / adapter-language.test.ts`, `kernel: run.ts / retry.ts`, `analyzer-rules: adapter.ts / analyzer.ts`, `core-model: zod / core-model/src/errors.ts`, `capture: stabilize.ts / stabilize.test.ts`, `core-model: domain.ts / core-model/src/report.ts`, `annotation: annotator.test.ts / golden.test.ts`, `core-model: finding.ts / finding.test.ts`, `package.json: package.json / scripts`, `capture: capture/test/support/fixture / capture-navigation.browser.t`, `cli: compose-core.ts / system.ts`, `capture: capture/test/support/fakes.t / capture/test/support/harness`, `core-model: test/fixtures.ts / ids.ts`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `kernel: FlawDotError / ai-session.ts`, `capture: navigation.ts / checkArrival()`, `ai-provider: sampleAiRequest() / helpers.ts`, `analyzer-rules: axe-results.ts / parseAxeResults()`, `capture: raw.ts / raw.test.ts`, `report-view: report-view/test/support/fix / exporters/test/support/fixtu`, `analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t`, `core-model: Finding / numbering.test.ts`, `core-model: analysis.ts / singlePagePlan()`, `analyzer-ai: parse-pack.ts / parsePackMarkdown()`, `analyzer-ai: src/pack.ts / build-requests.ts`, `capture: originOf() / navigation-errors.ts`, `ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts`, `core-model: contracts.test.ts / AiFulfiller`, `discovery: fetch-http.test.ts / fetch-http-gzip.test.ts`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `capture: login.browser.test.ts / login-storage.browser.test.t`, `capture: set-of-marks.ts / set-of-marks-cut.test.ts`, `cli: run-mcp.test.ts / support/io.ts`, `annotation: legend.ts / glyphs.ts`, `cli: main.ts / src/io.ts`, `cli: compose-core-storage.test.ts / compose-core.test.ts`, `cli: discovery-store.ts / discovery-store.test.ts`, `core-model: ai-request.test.ts / capture-limits.test.ts`, `annotation: annotator.ts / theme.ts`, `annotation: annotation/test/support/buil / finding()`, `kernel: ai-limits.test.ts / report-ai.test.ts`, `kernel: AiAnalysisRequest / ai-analysis.test.ts`, `analyzer-ai: analyzers.ts / analyzers.test.ts`, `capture: ref_playwright_core / marked.test.ts`, `core-model: core-model/src/estimate.ts / estimate.test.ts`, `analyzer-rules: principle.ts / analyzer-rules/src/index.ts`, `analyzer-ai: run-analyzer.ts / createProviderFulfiller()`, `capture: src/measure-path.ts / boxOfPath()`, `test-support: compose.browser.test.ts / ref_node_http`, `core-model: Element / marks.ts`, `core-model: sha256.ts / sha256Hex()`, `analyzer-ai: PromptPack / pack-sync.test.ts`, `analyzer-rules: severity.ts / severity.test.ts`, `capture: capture-marked.browser.test. / capture/src/png.ts`, `core-model: element-path.ts / parseSelectorPath()`, `mcp-server: request-queue.test.ts / answer()`, `analyzer-ai: merge-tiles.test.ts / drafts.ts`, `kernel: dedupe.test.ts / dedupe.ts`, `analyzer-rules: analyzer-rules/src/text.ts / sanitizeText()`, `ai-provider: ai-provider/test/no-network. / sourceFiles()`, `analyzer-ai: analyzer-ai/test/no-network. / API_HOST`, `storage: sqlite.boundary.test.ts / files()`, `core-model: core-model/test/tiles.test.t / at()`?**
  _High betweenness centrality (0.234) - this node is a cross-community bridge._
- **What connects `ADR-0001`, `ADR-0001`, `../../tsconfig.base.json` to the rest of the system?**
  _58 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `storage: ref_node_fs / ref_node_path` be split into smaller, more focused modules?**
  _Cohesion score 0.04101358411703239 - nodes in this community are weakly interconnected._
- **Why does `FlawDotError` connect `kernel: FlawDotError / ai-session.ts` to `storage: ref_node_fs / ref_node_path`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `discovery: AbortSignalLike / find-pages.ts`, `mcp-server: request-queue.test.ts / answer()`, `kernel: kernel/test/support/fakes.ts / makeKernel()`, `storage: db.ts / sqlite/storage.ts`, `storage: storage/src/index.ts / create.ts`, `mcp-server: connect.ts / connect()`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `storage: secrets.support.ts / secrets.create.test.ts`, `core-model: RunId / core-model/src/ports.ts`, `mcp-server: progress.test.ts / login-wait.test.ts`, `capture: capture.ts / createUrlCapture()`, `kernel: src/fixtures.ts / runId()`, `capture: frames.ts / frames.test.ts`, `mcp-server: result.ts / tool.ts`, `kernel: steps.ts / task.ts`, `mcp-server: mcp-server/src/format.ts / plain`, `core-model: core-model/test/tiles.test.t / at()`, `kernel: kernel/src/report.ts / finding-state.ts`, `test-support: test-support/src/index.ts / src/harness.ts`, `discovery: src/discover.ts / find-pages-more-links.test.t`, `capture: src/rendered-links.ts / isFlawDotError()`, `capture: Capture / capture-kit.ts`, `mcp-server: format-site.ts / cancel.ts`, `ai-provider: fixture-file.ts / ai-provider/src/index.ts`, `mcp-server: core-model/src/index.ts / discoveries.ts`, `core-model: session.ts / SessionState`, `capture: capture/src/login.ts / capture/src/index.ts`, `kernel: flawdot.ts / kernel/src/index.ts`, `core-model: scoring.ts / scoring.test.ts`, `analyzer-rules: catalog.ts / adapter-language.test.ts`, `kernel: run.ts / retry.ts`, `analyzer-rules: adapter.ts / analyzer.ts`, `core-model: zod / core-model/src/errors.ts`, `capture: stabilize.ts / stabilize.test.ts`, `core-model: domain.ts / core-model/src/report.ts`, `annotation: annotator.test.ts / golden.test.ts`, `core-model: finding.ts / finding.test.ts`, `capture: capture/test/support/fixture / capture-navigation.browser.t`, `capture: capture/test/support/fakes.t / capture/test/support/harness`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `kernel: vitest / cancel-run.test.ts`, `ai-provider: sampleAiRequest() / helpers.ts`, `analyzer-rules: axe-results.ts / parseAxeResults()`, `capture: raw.ts / raw.test.ts`, `core-model: analysis.ts / singlePagePlan()`, `analyzer-ai: src/pack.ts / build-requests.ts`, `capture: originOf() / navigation-errors.ts`, `ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `annotation: legend.ts / glyphs.ts`, `mcp-server: request-queue.ts / mcp-server/src/ports.ts`, `cli: compose-core-storage.test.ts / compose-core.test.ts`, `annotation: annotator.ts / theme.ts`, `kernel: ai-limits.test.ts / report-ai.test.ts`, `kernel: AiAnalysisRequest / ai-analysis.test.ts`, `analyzer-ai: analyzers.ts / analyzers.test.ts`, `core-model: core-model/src/estimate.ts / estimate.test.ts`, `analyzer-ai: run-analyzer.ts / createProviderFulfiller()`, `capture: src/measure-path.ts / boxOfPath()`, `capture: capture-marked.browser.test. / capture/src/png.ts`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `discovery: find-pages.test.ts / find-pages-rendered.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06750700280112044 - nodes in this community are weakly interconnected._
- **Why does `zod` connect `core-model: zod / core-model/src/errors.ts` to `analyzer-rules: axe-results.ts / parseAxeResults()`, `core-model: session.ts / SessionState`, `core-model: analysis.ts / singlePagePlan()`, `core-model: scoring.ts / scoring.test.ts`, `analyzer-rules: catalog.ts / adapter-language.test.ts`, `analyzer-rules: evidence.ts / dataOf()`, `core-model: domain.ts / core-model/src/report.ts`, `mcp-server: result.ts / tool.ts`, `core-model: finding.ts / finding.test.ts`, `mcp-server: mcp-server/src/format.ts / plain`, `core-model: test/fixtures.ts / ids.ts`, `mcp-server: format-site.ts / cancel.ts`, `cli: cli/package.json / devDependencies`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `createSecretStore (keyring or file)` and `@flawdot/mcp-server`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
