# Graph Report - FlawDot (2026-12-22)

## Corpus Check

- Verdict: corpus is large enough that graph structure adds value.

## Summary

- 3640 nodes · 10795 edges · 145 communities (140 shown, 5 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 162 edges (avg confidence: 0.85)

## Community Hubs (Navigation)

- storage: db.ts / sqlite/storage.ts
- capture: frames.ts / raw.ts
- discovery: find-pages.test.ts / find-pages-rendered.test.ts
- storage: create.ts / secrets/key-vault.ts
- cli: ref_node_path / compose-core.ts
- storage: ref_node_fs / ref_node_url
- mcp-server: connect.ts / Connected
- discovery: src/discover.ts / find-pages-more-links.test.t
- mcp-server: connect() / progress.test.ts
- storage: src/artifact-store.ts / createDirectoryArtifactStore
- capture: capture.ts / playwright-core
- kernel: makePlan() / ai-step.test.ts
- mcp-server: core-model/src/index.ts / discoveries.ts
- core-model: RunId / core-model/src/ports.ts
- cli: run-mcp.test.ts / compose-mcp.ts
- mcp-server: tool.ts / parseOrThrow()
- mcp-server: format.ts / plain()
- kernel: flawdot.ts / Clock
- discovery: AbortSignalLike / find-pages.ts
- discovery: skeleton.ts / templates.ts
- kernel: Finding / kernel/test/report.test.ts
- annotation: layout.ts / layout.test.ts
- kernel: kernel/src/report.ts / finding-state.ts
- storage: storage/src/index.ts / ref_node_os
- core-model: kernel/test/support/fakes.ts / plugins.ts
- mcp-server: test-support/src/index.ts / sampleAiRequest()
- capture: capture/src/login.ts / capture/src/index.ts
- kernel: makeKernel() / run.happy.test.ts
- analyzer-rules: adapter.test.ts / analyzer.test.ts
- kernel: steps.ts / Capture
- kernel: run.ts / retry.ts
- core-model: scoring.ts / scoring.test.ts
- storage: secrets.support.ts / secrets.create.test.ts
- test-support: src/harness.ts / rejectionOf()
- capture: FlawDotError / originOf()
- discovery: sources.ts / routes-and-svg.test.ts
- discovery: markup.ts / scanTags()
- discovery: find-pages.server.test.ts / support/errors.ts
- .github: security.yml / steps
- analyzer-rules: ReportLanguage / catalog.ts
- .github: steps / check
- package.json: package.json / scripts
- capture: src/rendered-links.ts / open-menus.ts
- mcp-server: result.ts / next.ts
- cli: cli/package.json / devDependencies
- storage: restrict.ts / Restrict
- capture: createUrlCapture() / marked.ts
- core-model: domain.ts / domain.test.ts
- core-model: finding.ts / finding.test.ts
- capture: navigation.ts / checkArrival()
- capture: capture/test/support/fixture / capture-navigation.browser.t
- core-model: session.ts / session.storage.test.ts
- core-model: core-model/src/errors.ts / schemas.ts
- kernel: ai-session.ts / ai-session.limits.test.ts
- capture: stabilize.ts / stabilize.test.ts
- ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts
- ai-provider: fixture-file.ts / ai-provider/src/index.ts
- ai-provider: helpers.ts / record.test.ts
- analyzer-rules: analyzer-rules/package.json / dependencies
- core-model: analysis.ts / test/fixtures.ts
- mcp-server: support/report.ts / set-finding-state.test.ts
- annotation: golden.test.ts / annotation/test/support/buil
- capture: capture-kit.ts / capture-failures.browser.tes
- mcp-server: mcp-server/package.json / dependencies
- mcp-server: format-site.ts / cancel.ts
- ai-provider: provider-fulfiller.test.ts / mcp-fulfiller.test.ts
- analyzer-rules: adapter.ts / principle.ts
- analyzer-ai: parse-pack.ts / parsePackMarkdown()
- test-support: src/fixtures.ts / runId()
- analyzer-rules: axe-results.ts / parseAxeResults()
- analyzer-rules: evidence.ts / dataOf()
- capture: set-of-marks.ts / set-of-marks-cut.test.ts
- storage: storage/package.json / @flawdot/test-support
- analyzer-ai: analyzer-ai/package.json / devDependencies
- analyzer-rules: analyzer.ts / createAxeAnalyzer()
- core-model: ai-request.ts / ai-request.test.ts
- scripts: check-task.mjs / bail()
- analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t
- capture: DEFAULT_VIEWPORTS / capture-marked.browser.test.
- annotation: annotator.test.ts / golden.ts
- analyzer-ai: src/pack.ts / build-requests.ts
- capture: login.browser.test.ts / login-storage.browser.test.t
- capture: Box / capture-shadow.browser.test.
- kernel: kernel/package.json / @flawdot/core-model
- cli: cli/tsconfig.json / compilerOptions
- tsconfig.base.json: compilerOptions / tsconfig.base.json
- ai-provider: ai-provider/package.json / devDependencies
- annotation: annotation/package.json / dependencies
- annotation: legend.ts / glyphs.ts
- capture: capture/package.json / dependencies
- core-model: ids.ts / numbering.test.ts
- analyzer-ai: analyzers.ts / Category
- capture: capture/test/support/fakes.t / capture/test/support/harness
- core-model: core-model/src/report.ts / report-groups.ts
- analyzer-ai: create-ai-analyzer.ts / create-ai-analyzer.test.ts
- scripts: diff-coverage.mjs / addLine()
- annotation: svg.ts / renderMarksSvg()
- discovery: createUrlDiscovery / flawdot_* MCP tools
- discovery: discovery/package.json / dependencies
- test-support: test-support/package.json / dependencies
- ai-provider: @flawdot/ai-provider / @flawdot/analyzer-ai
- core-model: AiAnalysisRequest / record.ts
- core-model: core-model/package.json / dependencies
- .oxlintrc.json: .oxlintrc.json / rules
- analyzer-ai: ui-visual prompt pack (v3) / ux-usability prompt pack (v3
- annotation: extract-glyphs.mjs / bytes
- core-model: sha256.ts / sha256Hex()
- storage: secret-store.child.mjs / again()
- capture: @flawdot/capture / @flawdot/analyzer-rules
- core-model: element-path.ts / parseSelectorPath()
- kernel: vitest / kept-findings.test.ts
- core-model: events.ts / viewportNameSchema
- core-model: marks.ts / marks.test.ts
- analyzer-rules: severity.ts / severity.test.ts
- annotation: Composition root (compose-co / @flawdot/mcp-server
- cli: system.ts / findingIdSchema
- mcp-server: RunSummary / RunHandle
- scripts: bench-gate.mjs / bail()
- scripts: floor-guard.mjs / scan()
- ai-provider: ai-provider/tsconfig.json / compilerOptions
- analyzer-ai: analyzer-ai/tsconfig.json / compilerOptions
- analyzer-rules: analyzer-rules/tsconfig.json / compilerOptions
- annotation: annotator.ts / theme.ts
- annotation: annotation/tsconfig.json / compilerOptions
- capture: capture/tsconfig.json / compilerOptions
- discovery: discovery/tsconfig.json / compilerOptions
- kernel: executeRun and steps pipelin / @flawdot/kernel
- kernel: kernel/tsconfig.json / compilerOptions
- mcp-server: mcp-server/tsconfig.json / compilerOptions
- test-support: test-support/tsconfig.json / compilerOptions
- analyzer-ai: pack-sync.test.ts / pack-version.test.ts
- pnpm-workspace.yaml: pnpm-workspace.yaml / overrides
- annotation: shrink.test.ts / shrink.ts
- storage: @flawdot/storage / createLoginSession (manual l
- cli: dependencies / axe-core
- core-model: @flawdot/core-model README / parseOrThrow and strict Zod
- core-model: core-model/tsconfig.json / compilerOptions
- analyzer-ai: analyzer-ai/test/no-network. / API_HOST
- capture: marked.test.ts / pngBytes()
- storage: sqlite.hold-lock.mjs / { DatabaseSync }
- README.md: FlawDot (project README) / Code map (assets/code-map.sv
- cli: scripts / build
- core-model: core-model/test/tiles.test.t / at()
- tsconfig.json: tsconfig.json / files
- ai-provider: record-fixtures.mjs / args

## God Nodes (most connected - your core abstractions)

1. `vitest` - 273 edges
2. `FlawDotError` - 247 edges
3. `AbortSignalLike` - 69 edges
4. `originOf()` - 58 edges
5. `RunId` - 44 edges
6. `Finding` - 41 edges
7. `isFlawDotError()` - 38 edges
8. `playwright-core` - 38 edges
9. `ProjectId` - 37 edges
10. `Capture` - 36 edges

## Surprising Connections (you probably didn't know these)

- `ui-visual prompt pack (v3)` --conceptually_related_to--> `Verified (axe) vs AI suggestion` [INFERRED]
  packages/analyzer-ai/packs/ui-visual.md → README.md
- `@flawdot/capture` --conceptually_related_to--> `FlawDot (project README)` [INFERRED]
  packages/capture/README.md → README.md
- `@flawdot/mcp-server` --conceptually_related_to--> `createSecretStore (keyring or file)` [AMBIGUOUS]
  packages/mcp-server/README.md → packages/storage/README.md
- `FlawDotError` --calls--> `unreachable()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/kernel/test/retry.test.ts
- `FlawDotError` --calls--> `timeout()` [EXTRACTED]
  packages/core-model/src/errors.ts → packages/kernel/test/run.failures.test.ts

## Import Cycles

- None detected.

## Hyperedges (group relationships)

- **Three AI analyzer prompt packs** — packages_analyzer_ai_packs_conversion_conversion_pack [EXTRACTED 1.00]
- **AI fulfillers and fake provider sharing one contract** — packages_ai_provider_readme_provider_fulfiller, packages_ai_provider_readme_mcp_fulfiller, packages_ai_provider_readme_fake_provider_fixtures, packages_test_support_readme_contract_suites [EXTRACTED 1.00]
- **Packages in an analysis run** — packages_kernel_readme_execute_run, packages_capture_readme, packages_analyzer_rules_readme, packages_annotation_readme, packages_storage_readme [EXTRACTED 1.00]
- **Sealed secrets and logins storage** — packages_storage_readme_secret_store, packages_storage_readme_key_vault, packages_storage_readme_artifact_store [EXTRACTED 1.00]
- **AI analyzer prompt packs sharing scope, confidence and injection rules** — packages_analyzer_ai_packs_ui_visual, packages_analyzer_ai_packs_ux_usability, packages_analyzer_ai_packs_prompt_injection_defense, packages_analyzer_ai_packs_confidence_scale [INFERRED 0.85]
- **Adapters of core-model ports** — packages_capture_readme, packages_annotation_readme, packages_storage_readme [INFERRED 0.85]

## Communities (145 total, 5 thin omitted)

### Community 0 - "storage: db.ts / sqlite/storage.ts"

Cohesion: 0.06
Nodes (53): Settings, createSettingsRepository(), SettingsStorage, mergeSettings(), checkStored(), { DatabaseSync: Database }, makePrivate(), openDatabase() (+45 more)

### Community 1 - "capture: frames.ts / raw.ts"

Cohesion: 0.06
Nodes (58): childOrigin(), childRegion(), childScale(), intersects(), overlap(), placeElements(), Point, Region (+50 more)

### Community 2 - "discovery: find-pages.test.ts / find-pages-rendered.test.ts"

Cohesion: 0.07
Nodes (46): findPages(), FindPagesOptions, SAMPLE_PAGES, sampleInLinks(), accurate, discover(), SITE, at() (+38 more)

### Community 3 - "storage: create.ts / secrets/key-vault.ts"

Cohesion: 0.08
Nodes (40): SecretStore, API_KEY_MAX_LENGTH, assertApiKey(), connect(), createSecretStore(), fileFirst(), loadNativeKeyring(), locked() (+32 more)

### Community 4 - "cli: ref_node_path / compose-core.ts"

Cohesion: 0.05
Nodes (30): ROOT, listenOnSafePort(), UNSAFE_PORTS, UNSAFE_PORTS, CLI, env(), composeCore(), CoreGraph (+22 more)

### Community 5 - "storage: ref_node_fs / ref_node_url"

Cohesion: 0.04
Nodes (27): LIMITS, SCRIPT, SCRIPT, node(), Options, quick(), SCRIPT, sleep() (+19 more)

### Community 6 - "mcp-server: connect.ts / Connected"

Cohesion: 0.06
Nodes (29): AnalysisPlan, ReportData, ImageReader, McpServerDeps, ToolImage, RecordOutcome, RequestInbox, RequestQueue (+21 more)

### Community 7 - "discovery: src/discover.ts / find-pages-more-links.test.t"

Cohesion: 0.07
Nodes (33): never(), DiscoverOptions, RenderedLinks, RenderedPage, createUrlDiscovery(), Option, createRenderSession(), loginNote() (+25 more)

### Community 8 - "mcp-server: connect() / progress.test.ts"

Cohesion: 0.08
Nodes (29): ProgressEvent, defaultSettings(), createLoginRegistry(), PendingLogin, createRequestQueue(), createRunRegistry(), Progress, start() (+21 more)

### Community 9 - "storage: src/artifact-store.ts / createDirectoryArtifactStore"

Cohesion: 0.09
Nodes (39): KeyVault, SESSION_LIMITS, SessionState, createDirectoryArtifactStore(), ownLogin(), plainOf(), sealAgain(), settleShared() (+31 more)

### Community 10 - "capture: capture.ts / playwright-core"

Cohesion: 0.07
Nodes (29): readAriaSnapshot(), CAPTURE_TIMEOUT_MS, SettleInput, DocumentWatch, NO_DOCUMENT, Pending, watchDocuments(), FrameWatch (+21 more)

### Community 11 - "kernel: makePlan() / ai-step.test.ts"

Cohesion: 0.07
Nodes (36): analyzers(), empty, pages(), plan(), url(), empty, tiled(), ux (+28 more)

### Community 12 - "mcp-server: core-model/src/index.ts / discoveries.ts"

Cohesion: 0.07
Nodes (22): analysisPlanSchema, hasNoDuplicates(), pagesPlan(), singlePagePlan(), canonicalAddress(), DiscoveryResult, invalid(), options (+14 more)

### Community 13 - "core-model: RunId / core-model/src/ports.ts"

Cohesion: 0.09
Nodes (20): Project, Run, ViewportName, ProjectId, RunId, ArtifactStore, FindingRepository, ProjectRepository (+12 more)

### Community 14 - "cli: run-mcp.test.ts / compose-mcp.ts"

Cohesion: 0.07
Nodes (20): composeMcp(), McpOptions, checkNode(), resolveHome(), tooOld, Io, systemIo(), main() (+12 more)

### Community 15 - "mcp-server: tool.ts / parseOrThrow()"

Cohesion: 0.09
Nodes (28): VIEWPORT_NAMES, parseOrThrow(), schema, DiscoveryMemory, findProblem(), describeStarted(), refOf(), describeEstimate() (+20 more)

### Community 16 - "mcp-server: format.ts / plain()"

Cohesion: 0.09
Nodes (42): ReportFinding, ruleGroupSchema, FoundProblem, ADDRESS_MAX, allCapturesFailed(), BAND_LABEL, CATEGORY_LABEL, clean() (+34 more)

### Community 17 - "kernel: flawdot.ts / Clock"

Cohesion: 0.09
Nodes (31): SetFindingStateInput, CaptureOutcome, Annotator, Clock, LoginSession, cancelRun(), CancelRunDeps, CancelRunOutcome (+23 more)

### Community 18 - "discovery: AbortSignalLike / find-pages.ts"

Cohesion: 0.11
Nodes (37): DiscoveryNote, AbortSignalLike, crawl(), CrawlInput, CrawlResult, concatenate(), createFetchHttpClient(), FetchHttpOptions (+29 more)

### Community 19 - "discovery: skeleton.ts / templates.ts"

Cohesion: 0.09
Nodes (34): rank(), inspectTemplates(), add(), declaredLanguages(), languageCode(), languageForms(), MAX_LANGUAGES, isId() (+26 more)

### Community 20 - "kernel: Finding / kernel/test/report.test.ts"

Cohesion: 0.10
Nodes (29): AI_AXE_EQUIVALENTS, Finding, FindingState, markIdSchema, dedupeAiAgainstRules(), namesOfFindings(), ReportInput, found() (+21 more)

### Community 21 - "annotation: layout.ts / layout.test.ts"

Cohesion: 0.08
Nodes (40): distanceToRect(), distanceToSegment(), LayoutImage, Point, Rect, Arrow, byNumber(), Candidate (+32 more)

### Community 22 - "kernel: kernel/src/report.ts / finding-state.ts"

Cohesion: 0.09
Nodes (27): CATEGORIES, FindingId, ReportPage, compareRuns(), groupByFingerprint(), lookedAt(), RunComparison, RunFindings (+19 more)

### Community 23 - "storage: storage/src/index.ts / ref_node_os"

Cohesion: 0.08
Nodes (22): clip, PNG, DISCOVERY_MAX_AGE_MS, DISCOVERY_MAX_BYTES, DISCOVERY_MAX_PAGES, DiscoveryStoreOptions, nameOf(), folders (+14 more)

### Community 24 - "core-model: kernel/test/support/fakes.ts / plugins.ts"

Cohesion: 0.09
Nodes (27): Analyzed, run(), KernelOptions, AiMode, PageTarget, Viewport, FindingDraft, AiFulfiller (+19 more)

### Community 25 - "mcp-server: test-support/src/index.ts / sampleAiRequest()"

Cohesion: 0.09
Nodes (24): ANSWERS, finding(), runAnalyzer(), parseAiResponse(), analyzeWithAi(), draftsOfTiles(), isNotApplicable(), analyzer() (+16 more)

### Community 26 - "capture: capture/src/login.ts / capture/src/index.ts"

Cohesion: 0.10
Nodes (24): BrowserProvider, LAUNCH_FAILED, withContext(), Deadline, deadlineSignal(), readSessionStorage(), reportSessionStorage(), restoreSessionStorage() (+16 more)

### Community 27 - "kernel: makeKernel() / run.happy.test.ts"

Cohesion: 0.14
Nodes (27): analyzed(), drafts(), twoRuns(), PROJECT, twoRuns(), drafts(), unreachable(), twoPages (+19 more)

### Community 28 - "analyzer-rules: adapter.test.ts / analyzer.test.ts"

Cohesion: 0.09
Nodes (23): axeResultsToDrafts(), byPosition(), placeOnMarks(), ParsedAxeResults, ParsedNode, ParsedViolation, evidenceFor(), convert() (+15 more)

### Community 29 - "kernel: steps.ts / Capture"

Cohesion: 0.10
Nodes (24): Capture, FlawDotErrorShape, RuleAnalyzer, IdGenerator, AiAnalyzerResult, AiSession, toErrorShape(), RedrawFailure (+16 more)

### Community 30 - "kernel: run.ts / retry.ts"

Cohesion: 0.10
Nodes (23): RunStatus, createEventChannel(), EventChannel, assertLimit(), Limit, Monitor, saveEnd(), mapPool() (+15 more)

### Community 31 - "core-model: scoring.ts / scoring.test.ts"

Cohesion: 0.09
Nodes (30): aiTierSchema, reportLanguageSchema, reportDataSchema, Band, band(), bandSchema, categoryPenalty(), categoryScore() (+22 more)

### Community 32 - "storage: secrets.support.ts / secrets.create.test.ts"

Cohesion: 0.10
Nodes (24): KeyringModule, SecretStoreInternals, KeyVaultInternals, newFolder, viaFactory(), choose(), newFolder, Setup (+16 more)

### Community 33 - "test-support: src/harness.ts / rejectionOf()"

Cohesion: 0.13
Nodes (24): createInMemoryStorage(), create(), AiFulfillerFactory, AiFulfillerFixture, ALL_KINDS, EXTENSIONS, KINDS, runArtifactStoreContract() (+16 more)

### Community 34 - "capture: FlawDotError / originOf()"

Cohesion: 0.14
Nodes (27): asFlawDotError(), settleAndRead(), createGuard(), within(), cannotOpen(), isCertificateProblem(), isDownload(), isNetworkFailure() (+19 more)

### Community 35 - "discovery: sources.ts / routes-and-svg.test.ts"

Cohesion: 0.11
Nodes (25): HttpResponse, extractLinks(), MAX_LINKS_PER_PAGE, resolve(), ASSET_EXTENSIONS, isPageLike(), isRoutedAddress(), MAX_SEGMENTS (+17 more)

### Community 36 - "discovery: markup.ts / scanTags()"

Cohesion: 0.10
Nodes (24): runsScript(), decodeEntities(), findCode(), indexOfClosing(), isLetter(), isNameChar(), isSpace(), isXmlNameChar() (+16 more)

### Community 37 - "discovery: find-pages.server.test.ts / support/errors.ts"

Cohesion: 0.10
Nodes (20): answering(), open, serve(), open, serve(), NO_SITEMAP, open, SITE (+12 more)

### Community 38 - ".github: security.yml / steps"

Cohesion: 0.07
Nodes (33): concurrency, cancel-in-progress, group, name, runs-on, steps, timeout-minutes, jobs (+25 more)

### Community 39 - "analyzer-rules: ReportLanguage / catalog.ts"

Cohesion: 0.09
Nodes (23): axeEntrySchema, axeItalianTexts(), CatalogSources, createRuleCatalog(), emptyCatalog, LANGUAGES, ownFileSchema, RuleCatalog (+15 more)

### Community 40 - ".github: steps / check"

Cohesion: 0.06
Nodes (31): name, runs-on, steps, strategy, timeout-minutes, concurrency, cancel-in-progress, group (+23 more)

### Community 41 - "package.json: package.json / scripts"

Cohesion: 0.08
Nodes (30): devDependencies, oxlint@1.94.0, oxlint-tsgolint@7.0.2007, prettier@3.10.1, typescript@7.0.2, vitest@5.1.0, @vitest/coverage-v8@5.1.0, engines (+22 more)

### Community 42 - "capture: src/rendered-links.ts / open-menus.ts"

Cohesion: 0.11
Nodes (18): openClosedDetails(), readRenderedPage(), RenderedPageLimits, RenderedPageReport, MAX_DETAILS, MAX_TRIGGERS, MENU_BUDGET_MS, readWithMenus() (+10 more)

### Community 43 - "mcp-server: result.ts / next.ts"

Cohesion: 0.12
Nodes (19): ConfirmDeps, createConfirm(), ElicitRequest, ElicitResponse, INSTRUCTIONS, errorResult(), HINT, Log (+11 more)

### Community 44 - "cli: cli/package.json / devDependencies"

Cohesion: 0.09
Nodes (28): bin, flawdot, devDependencies, @flawdot/analyzer-ai@workspace:_, @flawdot/analyzer-rules@workspace:_, @flawdot/annotation@workspace:_, @flawdot/discovery@workspace:_, @flawdot/mcp-server@workspace:* (+20 more)

### Community 45 - "storage: restrict.ts / Restrict"

Cohesion: 0.09
Nodes (22): ArtifactStoreOptions, failure(), pathOf(), PrivateTextFilesOptions, publishExclusively(), removeStaleTemporaries(), RENAME_BUSY, RENAME_PAUSES_MS (+14 more)

### Community 46 - "capture: createUrlCapture() / marked.ts"

Cohesion: 0.11
Nodes (21): createUrlCapture(), addMarkOverlay(), MarkOverlayArgument, removeMarkOverlay(), shootMarked(), IHDR, pngSize(), SIGNATURE (+13 more)

### Community 47 - "core-model: domain.ts / domain.test.ts"

Cohesion: 0.11
Nodes (22): AI_TIERS, aiModeSchema, boxSchema, captureOutcomeSchema, captureSchema, captureTruncationSchema, ELEMENT_NAME_MAX, elementSchema (+14 more)

### Community 48 - "core-model: finding.ts / finding.test.ts"

Cohesion: 0.10
Nodes (25): Comparison, COMPARISONS, comparisonSchema, FindingContext, FindingStateChange, findingStateSchema, fingerprint(), FingerprintInput (+17 more)

### Community 49 - "capture: navigation.ts / checkArrival()"

Cohesion: 0.16
Nodes (21): countDeclaredLanguages(), countLoginPasswordFields(), countModalPasswordFields(), ArrivalPage, ArrivalResponse, checkArrival(), checkLoginOverPage(), differingLanguagePrefixes() (+13 more)

### Community 50 - "capture: capture/test/support/fixture / capture-navigation.browser.t"

Cohesion: 0.12
Nodes (19): harness, harness, closedPort(), CONTENT_TYPES, contentTypeOf(), DOWNLOAD_PATH, flipPath(), HANG_PATH (+11 more)

### Community 51 - "core-model: session.ts / session.storage.test.ts"

Cohesion: 0.12
Nodes (19): loginForSite(), bare(), cookieReaches(), cookieSchema, hasSessionContent(), indexedDbSchema, isAddress(), isPublicSuffix() (+11 more)

### Community 52 - "core-model: core-model/src/errors.ts / schemas.ts"

Cohesion: 0.09
Nodes (19): ERROR_CODES, FlawDotErrorCode, flawDotErrorCodeSchema, FlawDotErrorOptions, flawDotErrorShapeSchema, RETRYABLE_BY_DEFAULT, routeOf(), principleSchema (+11 more)

### Community 53 - "kernel: ai-session.ts / ai-session.limits.test.ts"

Cohesion: 0.10
Nodes (21): count(), ESTIMATE, estimateRun(), RunEstimate, accurate, economy, none, subscription (+13 more)

### Community 54 - "capture: stabilize.ts / stabilize.test.ts"

Cohesion: 0.14
Nodes (18): BANNER_RULES, BannerRules, hidingStyleFor(), applyStyle(), HideBannersArgument, hideConsentBanners(), LazyArgument, loadLazyContent() (+10 more)

### Community 55 - "ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts"

Cohesion: 0.15
Nodes (15): cancelled(), raceAbort(), RaceOptions, Sleep, sleep(), onAbort(), throwIfAborted(), timedOut() (+7 more)

### Community 56 - "ai-provider: fixture-file.ts / ai-provider/src/index.ts"

Cohesion: 0.19
Nodes (19): createFakeProvider(), load(), FakeProviderOptions, asRecord(), broken(), FakeFixture, FakeStep, ifThere() (+11 more)

### Community 57 - "ai-provider: helpers.ts / record.test.ts"

Cohesion: 0.15
Nodes (19): fixtureExists(), fixturePath(), writeFixture(), recordFixtures(), RecordInterrupted, folder(), answer, failure (+11 more)

### Community 58 - "analyzer-rules: analyzer-rules/package.json / dependencies"

Cohesion: 0.10
Nodes (25): dependencies, axe-core@4.14.1, @axe-core/playwright@4.14.0, @flawdot/core-model@workspace:_, playwright-core@1.65.1, zod@4.6.7, devDependencies, @flawdot/capture@workspace:_ (+17 more)

### Community 59 - "core-model: analysis.ts / test/fixtures.ts"

Cohesion: 0.13
Nodes (19): count, pageTemplate(), runSummarySchema, setFindingStateInputSchema, pathOf(), findingStateChangeSchema, fingerprintSchema, projectIdSchema (+11 more)

### Community 60 - "mcp-server: support/report.ts / set-finding-state.test.ts"

Cohesion: 0.15
Nodes (17): PREVIOUS, withComparison(), FP, start(), FP_A, FP_B, FP_C, page() (+9 more)

### Community 61 - "annotation: golden.test.ts / annotation/test/support/buil"

Cohesion: 0.15
Nodes (21): edges, folder, links(), PAGE_BLOCKS, pageFindings(), Scene, scenes(), BoxTuple (+13 more)

### Community 62 - "capture: capture-kit.ts / capture-failures.browser.tes"

Cohesion: 0.18
Nodes (15): kit, kit, kit, kit, boxOf(), desktop, expectBox(), sharpDesktop (+7 more)

### Community 63 - "mcp-server: mcp-server/package.json / dependencies"

Cohesion: 0.10
Nodes (24): @flawdot/kernel@workspace:_, dependencies, @flawdot/core-model@workspace:_, @flawdot/kernel@workspace:_, @modelcontextprotocol/server@2.4.0, zod@4.6.7, devDependencies, @flawdot/test-support@workspace:_ (+16 more)

### Community 64 - "mcp-server: format-site.ts / cancel.ts"

Cohesion: 0.17
Nodes (22): describeProgress(), plural(), BAND_TEXT, describeAlreadyOver(), describeCancel(), describeClosedOrphan(), describeDiscovery(), describeNotStoppable() (+14 more)

### Community 65 - "ai-provider: provider-fulfiller.test.ts / mcp-fulfiller.test.ts"

Cohesion: 0.10
Nodes (9): DEFAULT_MCP_TIMEOUT_MS, answer, busy, never(), scriptedProvider(), McpRequestQueue, answer, CountingSignal (+1 more)

### Community 66 - "analyzer-rules: adapter.ts / principle.ts"

Cohesion: 0.13
Nodes (19): draftFor(), firstText(), isDocumentRoot(), NODES_LOOKED_AT_MAX, NODES_PER_RULE_MAX, ownerOfDocument(), Placed, Placement (+11 more)

### Community 67 - "analyzer-ai: parse-pack.ts / parsePackMarkdown()"

Cohesion: 0.15
Nodes (19): entries, OUTPUT, PACKS, RuleKeySpec, CATEGORY_OF, fail(), FRONT_KEYS, normalizeSource() (+11 more)

### Community 68 - "test-support: src/fixtures.ts / runId()"

Cohesion: 0.15
Nodes (14): hostilePage(), runSchema, findingSchema, started(), done, runOf(), { newHome, open }, makeRun() (+6 more)

### Community 69 - "analyzer-rules: axe-results.ts / parseAxeResults()"

Cohesion: 0.15
Nodes (17): checkSchema, checksOf(), impactSchema, isRecord(), needsReviewOf(), nodeOf(), parseAxeResults(), ParsedCheck (+9 more)

### Community 70 - "analyzer-rules: evidence.ts / dataOf()"

Cohesion: 0.15
Nodes (22): allowedAttrData, attributeNotAllowed(), contrast(), contrastData, dataOf(), decimal(), Extractor, EXTRACTORS (+14 more)

### Community 71 - "capture: set-of-marks.ts / set-of-marks-cut.test.ts"

Cohesion: 0.15
Nodes (16): byDocument(), byPriority(), byReadingOrder(), cleanName(), dropOutsideCut(), hasUsableBox(), isUsable(), KIND_PRIORITY (+8 more)

### Community 72 - "storage: storage/package.json / @flawdot/test-support"

Cohesion: 0.11
Nodes (20): @napi-rs/keyring@2.1.2, @flawdot/test-support@workspace:_, @types/node@24.19.2, @napi-rs/keyring, @flawdot/test-support, @types/node, dependencies, @flawdot/core-model@workspace:_ (+12 more)

### Community 73 - "analyzer-ai: analyzer-ai/package.json / devDependencies"

Cohesion: 0.12
Nodes (19): dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/ai-provider@workspace:_, @flawdot/test-support@workspace:*, @types/node@24.19.2, exports, @flawdot/ai-provider (+11 more)

### Community 74 - "analyzer-rules: analyzer.ts / createAxeAnalyzer()"

Cohesion: 0.21
Nodes (16): axeOffenders(), ConvertDeps, plan(), targetsToMeasure(), ANALYSIS_TIMEOUT_MS, AxeAnalyzerDeps, createAxeAnalyzer(), analyze() (+8 more)

### Community 75 - "core-model: ai-request.ts / ai-request.test.ts"

Cohesion: 0.13
Nodes (16): AI_MODEL_LABEL, AiModel, byRank(), Candidate, DroppedFinding, droppedInAnswer(), DroppedReason, normalizeRuleKey() (+8 more)

### Community 76 - "scripts: check-task.mjs / bail()"

Cohesion: 0.12
Nodes (12): bail(), defaultPhases(), limits, limitsFile, onCi, phasesFile, pnpm(), readJson() (+4 more)

### Community 77 - "analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t"

Cohesion: 0.13
Nodes (14): analyze(), analyzed, harness, RECT_OF, rectsOf(), FixtureServer, startFixtureServer(), idleSignal (+6 more)

### Community 78 - "capture: DEFAULT_VIEWPORTS / capture-marked.browser.test."

Cohesion: 0.14
Nodes (10): contextOptionsFor(), ViewportContextOptions, harness, mobileSharp, harness, sizeOf(), harness, colorName() (+2 more)

### Community 79 - "annotation: annotator.test.ts / golden.ts"

Cohesion: 0.18
Nodes (14): createSharpAnnotator(), annotate(), folder, CHANNEL_TOLERANCE, compareGolden(), GOLDEN_FOLDER, GoldenResult, MAX_DIFFERING_SHARE (+6 more)

### Community 80 - "analyzer-ai: src/pack.ts / build-requests.ts"

Cohesion: 0.22
Nodes (13): buildRequests(), planTiles(), requestIdFor(), TilePlan, LANGUAGE_NAMES, promptVersion(), renderInstructions(), pack (+5 more)

### Community 81 - "capture: login.browser.test.ts / login-storage.browser.test.t"

Cohesion: 0.12
Nodes (11): LoginSessionDeps, cookie(), harness, stateOf(), database, harness, rejectionOf(), LOGIN_SET_PATH (+3 more)

### Community 82 - "capture: Box / capture-shadow.browser.test."

Cohesion: 0.13
Nodes (10): Visit, BOXES, harness, Measured, NOWHERE, BOXES, kit, Visit (+2 more)

### Community 83 - "kernel: kernel/package.json / @flawdot/core-model"

Cohesion: 0.12
Nodes (17): @flawdot/core-model@workspace:_, @flawdot/storage@workspace:_, dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/storage@workspace:_, @flawdot/test-support@workspace:*, @types/node@24.19.2 (+9 more)

### Community 84 - "cli: cli/tsconfig.json / compilerOptions"

Cohesion: 0.11
Nodes (16): compilerOptions, outDir, resolveJsonModule, rootDir, types, extends, include, ../../tsconfig.base.json (+8 more)

### Community 85 - "tsconfig.base.json: compilerOptions / tsconfig.base.json"

Cohesion: 0.11
Nodes (17): compilerOptions, composite, declaration, exactOptionalPropertyTypes, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 86 - "ai-provider: ai-provider/package.json / devDependencies"

Cohesion: 0.14
Nodes (16): dependencies, @flawdot/core-model@workspace:_, devDependencies, @flawdot/test-support@workspace:_, @types/node@24.19.2, exports, @flawdot/core-model, @flawdot/test-support (+8 more)

### Community 87 - "annotation: annotation/package.json / dependencies"

Cohesion: 0.14
Nodes (16): dependencies, @flawdot/core-model@workspace:*, sharp@0.35.5, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, sharp (+8 more)

### Community 88 - "annotation: legend.ts / glyphs.ts"

Cohesion: 0.24
Nodes (8): charactersOf(), glyphOf(), layoutNumeral(), layoutText(), PlacedGlyph, PlacedText, measureLegend(), overlapArea()

### Community 89 - "capture: capture/package.json / dependencies"

Cohesion: 0.14
Nodes (16): dependencies, @flawdot/core-model@workspace:*, playwright-core@1.65.1, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, playwright-core (+8 more)

### Community 90 - "core-model: ids.ts / numbering.test.ts"

Cohesion: 0.18
Nodes (14): toFinding(), MarkId, compare(), compareEntries(), Entry, getOrCreate(), numberFindings(), runId (+6 more)

### Community 91 - "analyzer-ai: analyzers.ts / Category"

Cohesion: 0.30
Nodes (12): aiAnalyzers, conversionAnalyzer, packById(), uiVisualAnalyzer, uxUsabilityAnalyzer, GeneratedPack, PromptPack, Expected (+4 more)

### Community 92 - "capture: capture/test/support/fakes.t / capture/test/support/harness"

Cohesion: 0.23
Nodes (11): harness, LEVELS, UrlCaptureDeps, harness, idleSignal, PROJECT_ID, RUN_ID, target() (+3 more)

### Community 93 - "core-model: core-model/src/report.ts / report-groups.ts"

Cohesion: 0.17
Nodes (14): categorySchema, severitySchema, count, reportFindingSchema, reportPageSchema, RuleGroup, score, SuggestionList (+6 more)

### Community 94 - "analyzer-ai: create-ai-analyzer.ts / create-ai-analyzer.test.ts"

Cohesion: 0.23
Nodes (8): createAiAnalyzer(), ADR-0001, identityOf(), mergeTileDrafts(), ruleKeySet(), draft(), DraftOptions, testPack

### Community 95 - "scripts: diff-coverage.mjs / addLine()"

Cohesion: 0.13
Nodes (9): baseArg, changed, lcov, lcovPath, MIN, misses, top, tracked (+1 more)

### Community 96 - "annotation: svg.ts / renderMarksSvg()"

Cohesion: 0.35
Nodes (13): Annotation, PlacedLegend, arrow(), bracketPath(), brackets(), disc(), inkLine(), legendOf() (+5 more)

### Community 97 - "discovery: createUrlDiscovery / flawdot_* MCP tools"

Cohesion: 0.16
Nodes (13): createRenderedLinks (RenderedLinks port), Same-origin route guard, @flawdot/discovery, createUrlDiscovery, estimateRun (captures, minutes, cost), createFetchHttpClient, findPages, RenderSession (40 reads, 90 s) (+5 more)

### Community 98 - "discovery: discovery/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 99 - "test-support: test-support/package.json / dependencies"

Cohesion: 0.16
Nodes (13): dependencies, @flawdot/core-model@workspace:*, devDependencies, @types/node@24.19.2, exports, @flawdot/core-model, @types/node, name (+5 more)

### Community 100 - "ai-provider: @flawdot/ai-provider / @flawdot/analyzer-ai"

Cohesion: 0.17
Nodes (13): @flawdot/ai-provider, FakeProvider and fixtures (hash-keyed answer/error/sequence), Rules every fulfiller follows (errors thrown, no retry for AI_AUTH), McpFulfiller (subscription, queue, timeout), N1 no-network constraint, ProviderFulfiller (byok, retries), recordFixtures (spends API money, manual), @flawdot/analyzer-ai (+5 more)

### Community 101 - "core-model: AiAnalysisRequest / record.ts"

Cohesion: 0.24
Nodes (9): RecordOptions, RecordResult, AiAnalysisRequest, AiFulfillment, AiTier, AiProvider, CostEstimate, AiAnalysisResponse (+1 more)

### Community 102 - "core-model: core-model/package.json / dependencies"

Cohesion: 0.18
Nodes (12): dependencies, tldts@7.6.6, zod@4.6.7, exports, tldts, zod, name, private (+4 more)

### Community 103 - ".oxlintrc.json: .oxlintrc.json / rules"

Cohesion: 0.17
Nodes (11): categories, correctness, ignorePatterns, options, typeAware, overrides, plugins, rules (+3 more)

### Community 104 - "analyzer-ai: ui-visual prompt pack (v3) / ux-usability prompt pack (v3"

Cohesion: 0.21
Nodes (12): Confidence scale (MIN_CONFIDENCE placeholders), applicable:false for pages without a decision step, Conversion prompt pack (12 rule keys), Honest fixes only (no false urgency, scarcity, fake reviews), Prompt-injection defense (page content is data), ui-visual prompt pack (v3), ui-visual do-not-report scope boundaries, ui-visual rule keys (14) (+4 more)

### Community 105 - "annotation: extract-glyphs.mjs / bytes"

Cohesion: 0.17
Nodes (11): bytes, characters, digitCell, digitHeight, font, [fontPath, toolFolder], glyphs, lines (+3 more)

### Community 106 - "core-model: sha256.ts / sha256Hex()"

Cohesion: 0.27
Nodes (9): at(), fractionalBits(), INITIAL_HASH, padded(), PRIMES, rotateRight(), ROUND_CONSTANTS, sha256Hex() (+1 more)

### Community 107 - "storage: secret-store.child.mjs / again()"

Cohesion: 0.29
Nodes (7): again(), FileEntry, [home, keyringFile, delay, keyToSet], pause(), read(), wait(), write()

### Community 108 - "capture: @flawdot/capture / @flawdot/analyzer-rules"

Cohesion: 0.22
Nodes (10): @flawdot/analyzer-rules, axe-core run on live page, Placing axe elements on capture marks (markForBox), @flawdot/capture, Capture error codes (LOGIN_REQUIRED, UNREACHABLE, TIMEOUT), Iframe reading (|> selectors), LivePage and boxOf, Set-of-marks numbering (Node side) (+2 more)

### Community 109 - "core-model: element-path.ts / parseSelectorPath()"

Cohesion: 0.35
Nodes (9): stepsOf(), formatSelectorPath(), mapSelectorPath(), parseSelectorPath(), PieceRole, SELECTOR_FRAME_SEPARATOR, SELECTOR_PATH_STEPS_MAX, SELECTOR_SHADOW_SEPARATOR (+1 more)

### Community 111 - "core-model: events.ts / viewportNameSchema"

Cohesion: 0.20
Nodes (9): runStatusSchema, viewportNameSchema, pageStep, Phase, PHASES, phaseSchema, progressEventSchema, step (+1 more)

### Community 112 - "core-model: marks.ts / marks.test.ts"

Cohesion: 0.27
Nodes (7): BOX_TOLERANCE_PX, contains(), isOnPage(), Marked, markForBox(), pick(), sameBox()

### Community 113 - "analyzer-rules: severity.ts / severity.test.ts"

Cohesion: 0.33
Nodes (8): AxeImpact, BEST_PRACTICE_TAG, SEVERITY_OF_IMPACT, SEVERITY_OF_RULE, SeverityInput, severityOf(), of(), severityOf()

### Community 114 - "annotation: Composition root (compose-co / @flawdot/mcp-server"

Cohesion: 0.22
Nodes (10): @flawdot/annotation, Atkinson Hyperlegible glyph outlines, layoutMarks (45/90 degree arrows), renderMarksSvg (paths only, no font), @flawdot/cli README, Composition root (compose-core, compose-mcp), flawdot mcp command, @flawdot/mcp-server (+2 more)

### Community 115 - "cli: system.ts / findingIdSchema"

Cohesion: 0.29
Nodes (4): createIdGenerator(), systemClock, timePart(), findingIdSchema

### Community 116 - "mcp-server: RunSummary / RunHandle"

Cohesion: 0.20
Nodes (4): RunSummary, RunHandle, TrackedRun, FakeHandleOptions

### Community 117 - "scripts: bench-gate.mjs / bail()"

Cohesion: 0.22
Nodes (7): bail(), ids, limits, limitsFile, readJson(), resultsFolder, rows

### Community 118 - "scripts: floor-guard.mjs / scan()"

Cohesion: 0.27
Nodes (9): APPROVED_OSV_CONFIG, argBase, bail(), findings, flag(), git(), scan(), top (+1 more)

### Community 119 - "ai-provider: ai-provider/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 120 - "analyzer-ai: analyzer-ai/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 121 - "analyzer-rules: analyzer-rules/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 122 - "annotation: annotator.ts / theme.ts"

Cohesion: 0.44
Nodes (5): SharpAnnotatorDeps, ShrinkLimits, ShrunkPng, DEFAULT_THEME, MarkTheme

### Community 123 - "annotation: annotation/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 124 - "capture: capture/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 125 - "discovery: discovery/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 126 - "kernel: executeRun and steps pipelin / @flawdot/kernel"

Cohesion: 0.25
Nodes (8): @flawdot/kernel, buildReport, createFlawDot / analyze / report, executeRun and steps pipeline, Run heartbeat and cancel requests, Migrations via user_version, Project id host~port, SQLite storage (createSqliteStorage)

### Community 127 - "kernel: kernel/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 128 - "mcp-server: mcp-server/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 129 - "test-support: test-support/tsconfig.json / compilerOptions"

Cohesion: 0.22
Nodes (8): compilerOptions, outDir, rootDir, types, extends, include, ../../tsconfig.base.json, references

### Community 130 - "analyzer-ai: pack-sync.test.ts / pack-version.test.ts"

Cohesion: 0.32
Nodes (5): GENERATED_PACKS, files, PACKS, RELEASED, schemaSha256

### Community 131 - "pnpm-workspace.yaml: pnpm-workspace.yaml / overrides"

Cohesion: 0.25
Nodes (7): blockExoticSubdeps, minimumReleaseAge, minimumReleaseAgeExclude, overrides, cross-spawn, packages, trustPolicy

### Community 133 - "storage: @flawdot/storage / createLoginSession (manual l"

Cohesion: 0.38
Nodes (6): createLoginSession (manual login), @flawdot/storage, createDirectoryArtifactStore, createInMemoryStorage, createKeyVault and sealed FDSESS1 logins, createSecretStore (keyring or file)

### Community 134 - "cli: dependencies / axe-core"

Cohesion: 0.29
Nodes (7): dependencies, axe-core@4.14.1, @axe-core/playwright@4.14.0, playwright-core@1.65.1, sharp@0.35.5, axe-core, @axe-core/playwright

### Community 135 - "core-model: @flawdot/core-model README / parseOrThrow and strict Zod "

Cohesion: 0.29
Nodes (6): @flawdot/core-model README, Finding fingerprint (template based), numberFindings and markForBox, Ports and plugin interfaces, Score formula 100*e^(-penalty/40), toDrafts (AI response to finding drafts)

### Community 136 - "core-model: core-model/tsconfig.json / compilerOptions"

Cohesion: 0.29
Nodes (6): compilerOptions, outDir, rootDir, extends, include, ../../tsconfig.base.json

### Community 137 - "analyzer-ai: analyzer-ai/test/no-network. / API_HOST"

Cohesion: 0.33
Nodes (5): API_HOST, KEY_START, SDK, sourceFiles, src

### Community 138 - "capture: marked.test.ts / pngBytes()"

Cohesion: 0.47
Nodes (5): element(), fakePage(), input(), Script, pngBytes()

### Community 139 - "storage: sqlite.hold-lock.mjs / { DatabaseSync }"

Cohesion: 0.40
Nodes (3): { DatabaseSync }, db, [file, begin, holdMs, sql]

### Community 140 - "README.md: FlawDot (project README) / Code map (assets/code-map.sv"

Cohesion: 0.40
Nodes (5): Code map (assets/code-map.svg, graphify), FlawDot (project README), graphify, PolyForm Noncommercial License 1.0.0, Verified (axe) vs AI suggestion

### Community 141 - "cli: scripts / build"

Cohesion: 0.50
Nodes (4): scripts, build, test, test:dist

## Ambiguous Edges - Review These

- `@flawdot/mcp-server` → `createSecretStore (keyring or file)` [AMBIGUOUS]
  packages/storage/README.md · relation: conceptually_related_to

## Knowledge Gaps

- **49 isolated node(s):** `ADR-0001`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` (+44 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1203 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `kernel: vitest / kept-findings.test.ts` to `storage: db.ts / sqlite/storage.ts`, `capture: frames.ts / raw.ts`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `storage: create.ts / secrets/key-vault.ts`, `cli: ref_node_path / compose-core.ts`, `storage: ref_node_fs / ref_node_url`, `mcp-server: connect.ts / Connected`, `discovery: src/discover.ts / find-pages-more-links.test.t`, `mcp-server: connect() / progress.test.ts`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `capture: capture.ts / playwright-core`, `kernel: makePlan() / ai-step.test.ts`, `mcp-server: core-model/src/index.ts / discoveries.ts`, `cli: run-mcp.test.ts / compose-mcp.ts`, `mcp-server: tool.ts / parseOrThrow()`, `mcp-server: format.ts / plain()`, `kernel: flawdot.ts / Clock`, `discovery: skeleton.ts / templates.ts`, `kernel: Finding / kernel/test/report.test.ts`, `annotation: layout.ts / layout.test.ts`, `storage: storage/src/index.ts / ref_node_os`, `core-model: kernel/test/support/fakes.ts / plugins.ts`, `mcp-server: test-support/src/index.ts / sampleAiRequest()`, `capture: capture/src/login.ts / capture/src/index.ts`, `kernel: makeKernel() / run.happy.test.ts`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `kernel: steps.ts / Capture`, `kernel: run.ts / retry.ts`, `core-model: scoring.ts / scoring.test.ts`, `storage: secrets.support.ts / secrets.create.test.ts`, `test-support: src/harness.ts / rejectionOf()`, `capture: FlawDotError / originOf()`, `discovery: sources.ts / routes-and-svg.test.ts`, `discovery: markup.ts / scanTags()`, `discovery: find-pages.server.test.ts / support/errors.ts`, `analyzer-rules: ReportLanguage / catalog.ts`, `package.json: package.json / scripts`, `capture: src/rendered-links.ts / open-menus.ts`, `mcp-server: result.ts / next.ts`, `storage: restrict.ts / Restrict`, `capture: createUrlCapture() / marked.ts`, `core-model: domain.ts / domain.test.ts`, `core-model: finding.ts / finding.test.ts`, `capture: navigation.ts / checkArrival()`, `capture: capture/test/support/fixture / capture-navigation.browser.t`, `core-model: session.ts / session.storage.test.ts`, `core-model: core-model/src/errors.ts / schemas.ts`, `kernel: ai-session.ts / ai-session.limits.test.ts`, `capture: stabilize.ts / stabilize.test.ts`, `ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts`, `ai-provider: fixture-file.ts / ai-provider/src/index.ts`, `ai-provider: helpers.ts / record.test.ts`, `core-model: analysis.ts / test/fixtures.ts`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `annotation: golden.test.ts / annotation/test/support/buil`, `capture: capture-kit.ts / capture-failures.browser.tes`, `ai-provider: provider-fulfiller.test.ts / mcp-fulfiller.test.ts`, `analyzer-rules: adapter.ts / principle.ts`, `analyzer-ai: parse-pack.ts / parsePackMarkdown()`, `test-support: src/fixtures.ts / runId()`, `analyzer-rules: axe-results.ts / parseAxeResults()`, `capture: set-of-marks.ts / set-of-marks-cut.test.ts`, `analyzer-rules: analyzer.ts / createAxeAnalyzer()`, `core-model: ai-request.ts / ai-request.test.ts`, `analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t`, `capture: DEFAULT_VIEWPORTS / capture-marked.browser.test.`, `annotation: annotator.test.ts / golden.ts`, `analyzer-ai: src/pack.ts / build-requests.ts`, `capture: login.browser.test.ts / login-storage.browser.test.t`, `capture: Box / capture-shadow.browser.test.`, `annotation: legend.ts / glyphs.ts`, `core-model: ids.ts / numbering.test.ts`, `analyzer-ai: analyzers.ts / Category`, `capture: capture/test/support/fakes.t / capture/test/support/harness`, `analyzer-ai: create-ai-analyzer.ts / create-ai-analyzer.test.ts`, `core-model: sha256.ts / sha256Hex()`, `core-model: element-path.ts / parseSelectorPath()`, `core-model: events.ts / viewportNameSchema`, `core-model: marks.ts / marks.test.ts`, `analyzer-rules: severity.ts / severity.test.ts`, `cli: system.ts / findingIdSchema`, `annotation: annotator.ts / theme.ts`, `analyzer-ai: pack-sync.test.ts / pack-version.test.ts`, `annotation: shrink.test.ts / shrink.ts`, `analyzer-ai: analyzer-ai/test/no-network. / API_HOST`, `capture: marked.test.ts / pngBytes()`, `core-model: core-model/test/tiles.test.t / at()`?**
  _High betweenness centrality (0.186) - this node is a cross-community bridge._
- **What connects `ADR-0001`, `../../tsconfig.base.json`, `../../tsconfig.base.json` to the rest of the system?**
  _49 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `storage: db.ts / sqlite/storage.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06171025565677343 - nodes in this community are weakly interconnected._
- **Why does `FlawDotError` connect `capture: FlawDotError / originOf()` to `storage: db.ts / sqlite/storage.ts`, `capture: frames.ts / raw.ts`, `discovery: find-pages.test.ts / find-pages-rendered.test.ts`, `storage: create.ts / secrets/key-vault.ts`, `annotation: shrink.test.ts / shrink.ts`, `cli: ref_node_path / compose-core.ts`, `mcp-server: connect.ts / Connected`, `discovery: src/discover.ts / find-pages-more-links.test.t`, `mcp-server: connect() / progress.test.ts`, `storage: src/artifact-store.ts / createDirectoryArtifactStore`, `capture: capture.ts / playwright-core`, `kernel: makePlan() / ai-step.test.ts`, `mcp-server: core-model/src/index.ts / discoveries.ts`, `core-model: RunId / core-model/src/ports.ts`, `core-model: core-model/test/tiles.test.t / at()`, `mcp-server: tool.ts / parseOrThrow()`, `mcp-server: format.ts / plain()`, `kernel: flawdot.ts / Clock`, `discovery: AbortSignalLike / find-pages.ts`, `kernel: kernel/src/report.ts / finding-state.ts`, `core-model: kernel/test/support/fakes.ts / plugins.ts`, `mcp-server: test-support/src/index.ts / sampleAiRequest()`, `capture: capture/src/login.ts / capture/src/index.ts`, `kernel: makeKernel() / run.happy.test.ts`, `analyzer-rules: adapter.test.ts / analyzer.test.ts`, `kernel: steps.ts / Capture`, `kernel: run.ts / retry.ts`, `core-model: scoring.ts / scoring.test.ts`, `storage: secrets.support.ts / secrets.create.test.ts`, `test-support: src/harness.ts / rejectionOf()`, `discovery: find-pages.server.test.ts / support/errors.ts`, `analyzer-rules: ReportLanguage / catalog.ts`, `capture: src/rendered-links.ts / open-menus.ts`, `mcp-server: result.ts / next.ts`, `storage: restrict.ts / Restrict`, `capture: createUrlCapture() / marked.ts`, `core-model: finding.ts / finding.test.ts`, `capture: navigation.ts / checkArrival()`, `capture: capture/test/support/fixture / capture-navigation.browser.t`, `core-model: session.ts / session.storage.test.ts`, `core-model: core-model/src/errors.ts / schemas.ts`, `kernel: ai-session.ts / ai-session.limits.test.ts`, `capture: stabilize.ts / stabilize.test.ts`, `ai-provider: provider-fulfiller.ts / mcp-fulfiller.ts`, `ai-provider: fixture-file.ts / ai-provider/src/index.ts`, `ai-provider: helpers.ts / record.test.ts`, `core-model: analysis.ts / test/fixtures.ts`, `mcp-server: support/report.ts / set-finding-state.test.ts`, `capture: capture-kit.ts / capture-failures.browser.tes`, `mcp-server: format-site.ts / cancel.ts`, `ai-provider: provider-fulfiller.test.ts / mcp-fulfiller.test.ts`, `test-support: src/fixtures.ts / runId()`, `analyzer-rules: axe-results.ts / parseAxeResults()`, `analyzer-rules: analyzer.ts / createAxeAnalyzer()`, `analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t`, `annotation: annotator.test.ts / golden.ts`, `analyzer-ai: src/pack.ts / build-requests.ts`, `capture: login.browser.test.ts / login-storage.browser.test.t`, `annotation: legend.ts / glyphs.ts`, `analyzer-ai: analyzers.ts / Category`, `core-model: AiAnalysisRequest / record.ts`, `kernel: vitest / kept-findings.test.ts`, `annotation: annotator.ts / theme.ts`?**
  _High betweenness centrality (0.081) - this node is a cross-community bridge._
- **Should `capture: frames.ts / raw.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.062206572769953054 - nodes in this community are weakly interconnected._
- **Why does `playwright-core` connect `capture: capture.ts / playwright-core` to `cli: dependencies / axe-core`, `analyzer-rules: analyzer.ts / createAxeAnalyzer()`, `capture: src/rendered-links.ts / open-menus.ts`, `cli: cli/package.json / devDependencies`, `analyzer-rules: analyzer-rules/test/support/ / accessibility.browser.test.t`, `capture: createUrlCapture() / marked.ts`, `capture: marked.test.ts / pngBytes()`, `capture: DEFAULT_VIEWPORTS / capture-marked.browser.test.`, `capture: login.browser.test.ts / login-storage.browser.test.t`, `capture: Box / capture-shadow.browser.test.`, `capture: stabilize.ts / stabilize.test.ts`, `storage: storage/src/index.ts / ref_node_os`, `capture: capture/src/login.ts / capture/src/index.ts`, `capture: capture/test/support/fakes.t / capture/test/support/harness`, `capture: capture-kit.ts / capture-failures.browser.tes`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._

### Low-confidence Hints

_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `@flawdot/mcp-server` and `createSecretStore (keyring or file)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
