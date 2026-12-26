# Agent Instructions — Terra Mysticalculator

This repository is a fork of **Terra Mysticalculator**, a desktop Terra Mystica rules engine and board app built in **C# / .NET** and **Godot 4.7.1 (.NET edition)**. The goal of this fork is to convert the app into a **web app** while preserving full rules fidelity and visual/UX parity with the existing Godot client.

---

## Architecture & Key Docs

Start with these existing repo docs for the full architecture:
- `README.md` — full feature list, rules notes, file formats, and design principles
- `web/README.md` — web app executive summary, clickable architecture diagrams, C#/Godot→Web developer migration guide, and file map
- `Core/README.md` — standalone `.NET 8` rules engine (no Godot dependency; immutable `GameState`, single entrypoint `Rules.Apply(state, move)`)
- `tm-calc/scripts/README.md` — Godot 4.7 C# UI (all board art, icons, and SVG faction/landscape portraits are drawn in code)
- `ConvertTool/README.md` — CLI converter for Board Game Arena / Snellman game exports (`GameConvert/samples/` contains 268 sample games)

---

## Local Toolchain (Windows)

| Tool | Version / Path |
| :--- | :--- |
| **.NET SDK** | `.NET 10 SDK` (`dotnet` on `PATH`; builds both `net8.0` and `net10.0` projects) |
| **Godot (.NET / C#)** | `4.7.1.stable.mono.official` at `C:\Tools\Godot_v4.7.1-stable_mono_win64\Godot_v4.7.1-stable_mono_win64_console.exe` |
| **Node.js / npm** | Installed on `PATH` (use `npm.cmd` in PowerShell if execution policy blocks `npm.ps1`) |
| **Godot MCP server** | Submodule at `deps/godot-mcp` (built at `deps/godot-mcp/build/index.js`), registered as MCP server `godot` in `C:\Users\tapte\.gemini\config\mcp_config.json` |

> **Sandbox note:** Commands that invoke `dotnet` (NuGet config/cache), `C:\Tools\Godot_...`, or `tools\screenshot.ps1` need `BypassSandbox: true` on Windows because they access paths outside the workspace.

---

## Build, Test & Run Commands

```powershell
# Run the full Core rules test suite (705 tests)
dotnet test Core.Tests\Core.Tests.csproj --nologo

# Build the Godot C# project
dotnet build tm-calc\TMCalc.csproj --nologo

# One-time (or after clean clone) Godot resource/UID import
& 'C:\Tools\Godot_v4.7.1-stable_mono_win64\Godot_v4.7.1-stable_mono_win64_console.exe' --path tm-calc --headless --import

# Headless smoke-boot check
& 'C:\Tools\Godot_v4.7.1-stable_mono_win64\Godot_v4.7.1-stable_mono_win64_console.exe' --path tm-calc --headless --quit-after 5

# Convert a sample BGA/Snellman JSON game into a .tmcalc save (output goes to ConvertTool\out\)
dotnet run --project ConvertTool\ConvertTool.csproj -- GameConvert\samples\<sample>.json
```

---

## Godot MCP Server (`godot`)

The `godot` MCP server (`deps/godot-mcp`) is configured globally and provides:
- `get_godot_version`, `list_projects`, `get_project_info`
- `launch_editor`, `run_project`, `stop_project`, `get_debug_output`
- Scene & UID tools (`create_scene`, `add_node`, `load_sprite`, `save_scene`, `get_uid`, `update_project_uids`)

`godot-mcp` does **not** capture screenshots on its own — use the screenshot helper below for visual reference.

---

## Screenshot Helper (Visual Reference)

A CLI screenshot hook lives in `tm-calc/scripts/Main/MainScreenshot.cs` (inactive during normal play) with a PowerShell wrapper at `tools/screenshot.ps1`. It launches Godot briefly, renders the requested state, saves a pixel-accurate PNG of the viewport, and exits cleanly.

```powershell
# Initial setup screen
powershell -ExecutionPolicy Bypass -File tools\screenshot.ps1 -Out screenshots\start.png

# Mid-game board from a converted .tmcalc save, jumping to a bookmark
powershell -ExecutionPolicy Bypass -File tools\screenshot.ps1 -Out screenshots\r3.png -Load ConvertTool\out\bga-12345.tmcalc -Bookmark "R3_start"

# Step back N moves from the end of a save
powershell -ExecutionPolicy Bypass -File tools\screenshot.ps1 -Out screenshots\before_end.png -Load ConvertTool\out\bga-12345.tmcalc -Undo 10

# Open the bookmark map ("map") or game log ("log") overlay
powershell -ExecutionPolicy Bypass -File tools\screenshot.ps1 -Out screenshots\log.png -Load ConvertTool\out\bga-12345.tmcalc -Overlay log
```

**Supported parameters on `tools/screenshot.ps1`:**
- `-Out <path.png>` (required): destination PNG path (save temporary screenshots to your scratch directory or keep them untracked).
- `-Load <path.tmcalc>`: load a `.tmcalc` save file before capturing.
- `-Bookmark <name>`: jump to a bookmark (case-insensitive exact or substring match; automatic bookmarks include `"Session start"`, `"Starting VP"`, `"Game start"`, `"R2_start"`..`"R6_start"`).
- `-Undo <N>`: undo `N` moves after loading.
- `-Overlay <map|log>`: open the bookmark map or game log overlay.
- `-WaitFrames <N>`: rendered frames to wait before capture (default `6`).
- `-GodotPath <path>`: overrides `$env:GODOT_PATH` / default `C:\Tools\...` path.

> **Tip:** If you edit any C# code in `tm-calc/`, run `dotnet build tm-calc\TMCalc.csproj` before running `tools\screenshot.ps1`.

---

## Shared Art Assets (`assets/`)

Standalone `.svg` files committed under `assets/` are the **single source of truth** shared by both Godot and the web app:
- `assets/portraits/*.svg` (40 faction portraits, `256×256` with ring scaling baked in)
- `assets/landscapes/*.svg` (20 official special landscapes, `94×94`)
- `assets/fan-landscapes/*.svg` (33 Nafghar fan faction landscapes, `94×94`)

- **Godot (`tm-calc`)** embeds `..\assets\**\*.svg` at build time via `<EmbeddedResource>` in `tm-calc/TMCalc.csproj` and reads them through `tm-calc/scripts/Art/SvgAssets.cs`.
- **Web (`web/`)** serves `../assets/` at `${base}assets/` in dev/preview and copies it into `web/dist/assets/` on build via `sharedSvgAssetsPlugin` in `web/vite.config.ts`. Run `npm.cmd --prefix web run sync:assets` whenever SVGs are added or removed to refresh `web/src/art/asset-manifest.ts`.

---

## Web App (`web/`)

### Stack & Conventions
- **Framework & Build:** React 19 + Vite 8 + Tailwind CSS v4 + `vite-plugin-pwa` (offline SPA/PWA; `VITE_BASE` defaults to `./` for root and subpath deployment).
- **Rendering & Animation:** Pure DOM + Native SVG + CSS + Web Animations API (**no Three.js**).
- **TypeScript 7.1 + ESLint 10 Dual-Install:** `web/package.json` installs `"@typescript/native": "npm:typescript@^7.1.2"` (so `tsc` runs the native TS 7.1 compiler) alongside `"typescript": "npm:typescript@^6.0.0"` (so `typescript-eslint` runs without compatibility errors).
- **Architecture Boundaries (enforced by `web/eslint.config.js`):**
  - `web/src/core/` — pure immutable rules engine (**no React, no DOM globals, no `@ui`/`@art`/`@store`/`@storage`/`@convert`**).
  - `web/src/convert/` — pure BGA/Snellman game converter (**depends only on `@core/*`, no React/DOM**).
  - `web/src/store/` — zero-dependency `HistoryStore` using `useSyncExternalStore`.
  - `web/src/storage/` — IndexedDB autosave + `.tmcalc`/`.tmmap`/`.json` file I/O.
  - `web/src/art/` — procedural SVG builders + lazy URLs from `asset-manifest.ts`.
  - `web/src/ui/` — React 19 components, SVG board/panels, CSS/WAAPI animations.
- **Spelling & Save-Format Boundary:**
  - Use **American spelling** (`color`, `favor`, `center`) throughout TypeScript identifiers and UI code.
  - Map British property/enum names (`Favour`, `Colour`, etc.) strictly at the `.tmcalc` / `.tmmap` JSON boundary (`SaveGame`) so save files stay 100% round-trip compatible with Godot.
- **iOS Safari & Modern Web Standards:**
  - Run the `modern-web-guidance` skill before authoring new web UI/CSS/DOM features.
  - Support Desktop + iPad landscape first, plus a usable iPhone layout.
  - Use Pointer Events supporting **both** drag-and-drop and tap-to-select + tap-destination; never rely on hover-only tooltips or right-click-only actions (provide long-press / touch controls).
  - Use `100dvh`, `env(safe-area-inset-*)`, `--target-size` (`44px` on `pointer: coarse`), `-webkit-user-select: none` + `touch-action: none` on dedicated drag handles only, and `@media (prefers-reduced-motion: no-preference)` for opt-in motion.

### Ported Engine & Converter Contracts (Wave 1 Complete)
- **`@core/*` (`web/src/core/`):** Complete port of C# `Core/` (`data/`, `state/`, `moves/`, `rules/`, `record/`), verified by 705 ported Vitest tests (`web/src/core/__tests__/`).
  - Enums are string union types paired with `as const` ordered arrays (`FACTION_LIST`, `FACTION_INDEX`, `TRACKS`, `TERRAIN_WHEEL`, `PHASES`, etc.); `LandscapeOffer` is a numeric bitmask with `hasOffer` / `addOffer` / `removeOffer`.
  - `Move` (129 variants, discriminated on `$type`) and `GameEvent` (66 variants, discriminated on `kind`) use `camelCase` fields and American spelling (`TakeFavor`, `EditFavor`, `BonusSwapFavor`, `BonusSource` `'Favor'`, `BonusAction` `'SwapFavor'`, `PlayerColor` `'Gray'`, `LandscapeOffer.CovenantFavor`, `PowerSource` `'NeighboringBuild'`, `PointsArea` `'Favor'`; canonical faction ID `TimeTravellers` is kept exact).
  - `web/src/core/record/` implements the full `History` timeline tree (undo/redo, side lines, automatic & manual bookmarks, merge keys, game line, log, notes), `SaveGame` (`.tmcalc` v2 + v1 auto-migration), `MapFile` (`.tmmap`), `GameLog`, `GameStats`, `EndGame`, and `FinalScoring`.
  - `web/src/core/rules/index.ts` exports both standalone functions (`applyMove`, `legalDestinations`, `bonusOptions`, `transformChoices`, `spadeTargets`, etc.) and the `Rules` namespace object. Note: `rules/power.ts`'s `gainPower` is re-exported at `@core/index` as `gainPlayerPower` to avoid colliding with `state/power.ts`'s `gainPower`.
  - Bidirectional American TS ↔ British `.tmcalc`/`.tmmap` JSON wire mappings live in `web/src/core/moves/wire-mapping.ts` — update it if any new move, field, or enum value differs from C# wire names.
- **`@convert/*` (`web/src/convert/`):** Complete DOM-free, browser-safe port of `GameConvert/` (`bga/`, `snellman/`, `GameConversion`, `Bookmarklets`), matching C# `ConvertTool` identically across all 268 sample games (BGA 247/253, Snellman 14/15) with bidirectional `.tmcalc` round-trip compatibility.

### Web UI, Art & Store Contracts (Wave 2 Complete)
- **`@art/*` (`web/src/art/`):** Pure `.ts` modules only (`web/eslint.config.js` lints `src/art/**/*.ts`, no `.tsx`). Exports Godot palette & shading (`palette.ts`), pointy-topped hex + 64-pattern sand-banked river + bridge geometry (`hex-geometry.ts`), memoized 3D-projected isometric piece polygons (`pieces.ts`), 60 declarative `SvgShape` icon specs (`icons.ts`, rendered via `<IconSvg>` with zero `dangerouslySetInnerHTML`), board/tile metrics & `factionPortraitUrl`/`factionLandscapeUrl` (`tile-art.ts`), and auto-generated `asset-manifest.ts`.
- **`@store/*` & `@storage/*` (`web/src/store/`, `web/src/storage/`):**
  - `HistoryStore` (`history-store.ts`, `useSyncExternalStore`) wraps Core's `History` directly with 2s debounced IndexedDB autosave (`autosave.ts`), `.tmcalc`/`.tmmap`/BGA & Snellman `.json` import/export, 5s auto-clearing notes, and `computeGameStats()`.
  - `InteractionStore` (`interaction-store.ts`) isolates ephemeral client state (unified drag-and-drop & tap-to-select `selection`/`drag`, color wheel `pendingHexMenu`, `inspectedFaction`, `priestZonesExpanded`, `activeOverlay`, `setupDraft`, `mobileTab`).
  - `instructions.ts` ports Godot's top-line prompt (`getInstruction`), stack order (`getPanelStackOrder`), and step/player button modes.
- **`@ui/*` (`web/src/ui/`):** Shared contracts live in `contracts.ts` and shared SVG wrappers in `primitives/` (`IconSvg`, `PieceSvg`, `ResourceBadge`). Feature modules live in `setup/`, `board/`, `tiles/`, `panels/`, `chrome/`, `overlays/`, and `App.tsx`.
  - Desktop/iPad layout mirrors `tm-calc/scenes/main.tscn`: Player panels / setup pickers on the **left** (~47%), TopPanel + HexMap + RoundTiles + PowerActions + Cults/PriestZones + Favor/Pass/Key banks on the **right** (~53%); below `861px` (iPhone) switches to a `Board & Map` / `Players` tab toggle.
  - Blocking modals (`NotesDialog`, `EndgameScoreboardDialog`, `ImportJsonDialog`, `BookmarkletDialog`, `LandscapeChoiceDialog`) share `ModalDialog.tsx` using native `<dialog>` + `showModal()`, `closedby="any"` + Safari pointer outside-rect fallback, and `overscroll-behavior: contain` on `dialog:modal` & `::backdrop`.

### Full Parity, Expansions, Modes & Animations (Wave 3 Complete)
- **Transitions, Anchors & Store Parity:**
  - `HistoryStore` exposes `lastTransition` (`kind`, `before`, `after`, `move`, `events`, `revision`) on `HistorySnapshot` to drive animations on `dispatch`/`redo` and cancel immediately on `undo`/`jump`/`load`/`reset`.
  - `InteractionStore` holds two-sided landscape sides (`landscapeSidesShown`), `landscapePickerFaction`, multi-step fan-faction states (`djinniSwap`, `goblinsChoosing`, `architectsBridgeMoving`, `conspiratorsSwapReturn`, `wyrmRiverFirst`, `chashPowerAction`, `emberFlow`, `changelingB`, `changelingReturnChoice`, `witchesTownStepsChosen`, `shapeshiftTarget`, `safeEditorOpen`, `safeTakeOut`, `lookWheelFaction`), `customMapEditor` undo/redo state, `setupIssueIndex`, and `inFlightResources` count offsets.
  - `web/src/ui/anim-anchors.ts` defines canonical `data-anim-anchor` IDs (`animAnchorHex`, `animAnchorHolding`, `animAnchorPiece`, `animAnchorBridge`, `animAnchorWheelTerrain`, etc.) shared across map, panels, tiles, and animations.
- **Special Landscapes (Official, 더 IKM, Nafghar):**
  - `LandscapeTooltip.tsx` provides WCAG 1.4.13 hover, keyboard focus, visible `"i"` toggletip, and touch long-press details (`landscapeText`) with `Escape`/outside-tap dismiss and viewport clamping.
  - `LandscapeChoiceDialog.tsx` and `FactionSelectScreen.tsx` render full Side A/B descriptions for Nafghar fan-faction landscape picks (`AddPlayer` / `EditLandscapeIdea`). `PlayerPanelView.tsx` supports two-sided Side A/B flip pills and `opacity-30` placed ghost tokens; `HexMapView.tsx` / `CultBoardView.tsx` / `TileBanksView.tsx` implement cost pills, Chaos Portal, 더 IKM `AltarVolcano`, Witches 5 VP vs 3-step town bonus chips, Nomads `TakeCoinInstead`, Hall of the Covenant favors, and Mirage Gallery priest recall.
- **All 20 Fan Factions + Fire & Ice UI:**
  - `App.tsx` mounts `<ColorWheelOverlay>` globally for `lookWheelFaction` and auto-opened wheels (`Riverwalkers` `priestChoicesOwed`, `Geologists` `rockMovesOwed`/`MoveRock`, `Shapeshifters` `Shapeshift`/`LandscapeOffer.Shapeshift`).
  - Full UI parity across Treasurers (Safe offer tray, Nafghar `SafeTakeOut` steppers, `SettingUp` Safe Editor), Geologists (mini-wheel, rock cover/lift wheel, flying rocks), Changelings (B/C wheel, A/B/C pieces with A-halo, stronghold return-slot choice), Kingdom of Ember (stacked lava discs with lift, interactive `Rules.lavaFlowSoFar` path preview + free bridge spots), Children of the Wyrm (river tokens), Architects (bridge move), Conspirators (favor swap), Chash Dallah (dual power/coin payment chips & income track), Djinni (starting steps & lamp track swap), Goblins (treasures & Shrine), Firewalkers (pyro track), Selkies, Snow Shamans, Wisps, Atlanteans, Enlightened, Time Travellers, and Prospectors.
- **Calculator, Touch Edit Position & Custom Map Editor:**
  - `CalculatorGainBar.tsx` (`+1` Coin/Worker/Priest/Power; Power-only in Strict) and `NeutralBankPanel.tsx` (purple `#8a3b8f` neutral Dwelling/Bridge/Priest drag & tap-to-place/remove) mount inside `PlayerStackView.tsx`; `PassTileCard` exposes touch-friendly `-1c` pills.
  - `SettingUp` Edit Position uses touch-friendly `±` steppers across `PlayerPanelView`, `CultBoardView`, `TileBanksView`, and `HexMapView` (`setupReplace` modal) with zero reliance on right-click or Shift-click; `TopPanelBar` cycles `setupIssues(state)` when clicking the step button with failing checks.
  - `MapSelectScreen.tsx` implements pointer-drag hex painting synced with `InteractionStore.customMapEditor`, `.tmmap` import/export, `TopPanelBar` Undo/Redo priority, and automatic reopen when undoing `ChooseCustomMap`.
- **Web Animations, iOS Safari & PWA Subpath:**
  - `web/src/ui/animations/GatheringLightLayer.tsx` (`MainPoints.cs` + Geologists `FlyRocks` WAAPI orbs ticking `inFlightResources`) and `usePieceSlides.ts` (220ms WAAPI FLIP piece/bridge slides) use compositor-only transforms/opacity and skip spatial motion under `prefers-reduced-motion: reduce`.
  - `App.tsx` + `index.css` apply an active-drag-only iOS Safari rubber-band scroll lock (`tm-dragging-active` + `{ passive: false }` `touchmove` strictly while `drag?.isDragging` is true).
  - `web/public/icons/` includes generated PNG icons (`apple-touch-icon.png` 180×180, `tm-icon-192.png`, `tm-icon-512.png`) alongside `tm-icon.svg`; `vite.config.ts` (`VitePWA` + `sharedSvgAssetsPlugin`) is verified for both `./` and `VITE_BASE='/terramysticalculator/'` subpath builds.

### Web Gotchas & Workflow Tips
- **Always invoke Vitest/Prettier/ESLint via `npm.cmd --prefix web` (never bare `npx vitest` from repo root):** Running Vitest from the repository root creates a stray untracked `node_modules/.vite/vitest/` folder at repo root (`.gitignore` only ignores `web/node_modules/`).
- **Prettier path resolution & LF endings on Windows:** `npm.cmd --prefix web exec prettier -- --write <paths>` resolves `<paths>` against your current working directory (repo root), not `web/` — use `Push-Location web; npx.cmd prettier --write src/...; Pop-Location` or pass `web/src/...`. Because `.prettierrc.json` enforces `"endOfLine": "lf"`, always run `npm.cmd --prefix web run format:check` after creating new files on Windows.
- **ESLint & TS 7.1 rules:** Relative imports must omit `.ts`/`.tsx`/`.js` extensions, type-only imports must use `import type`, and `tsconfig.json` enforces `strict: true` + `noUncheckedIndexedAccess: true`.
- **Playwright E2E (`test:e2e`) tips:**
  - `App.tsx` restores `#g=v1.…` share hashes first (even when `?fresh=1#g=…` is present, skipping IndexedDB overwrite until a move is made), then IndexedDB autosave unless `?fresh=1` is in the URL — navigate to `/?fresh=1` in E2E tests for deterministic initial state.
  - `playwright.config.ts` serves the built bundle via `vite preview`, so run `npm.cmd --prefix web run build` before `test:e2e` (and use `BypassSandbox: true` on Windows for local port binding + browser launch).
  - Test against all 3 configured projects (`desktop-chromium`, `ipad-webkit`, `iphone-webkit`); `smoke.spec.ts`, `app-flow.spec.ts`, `parity-features.spec.ts`, `wave4-polish.spec.ts`, and `wave5-features.spec.ts` currently cover 54 E2E checks total.
- **Running single Vitest files from repo root:** Never run `npm.cmd --prefix web exec vitest -- run ...` — `npm exec` runs with CWD at repo root, breaking `@core/*` aliases and creating a stray root `node_modules/.vite/`. Always pass filters to the npm script: `npm.cmd --prefix web run test -- src/store/__tests__/history-store.test.ts`.
- **SVG `<g>` hit-testing with `document.elementsFromPoint()`:** `elementsFromPoint()` returns painted SVG leaf shapes (`<polygon>`, `<rect>`, `<path>`), not enclosing `<g data-drop-*>` wrappers. Always resolve SVG drop targets via `el.closest('[data-drop-...]')` (see `findDropElement` in `web/src/ui/board/useHexMapInteraction.ts`).
- **SVG hover-transparent buildings without intercepting hex clicks:** Layer 5 buildings sit above Layer 1 `[data-drop-hex]` hexes, so buildings must keep `pointerEvents="none"` or pointer/Playwright clicks fail. Drive `@media (hover: hover)` transparency from mouse-only (`e.pointerType === 'mouse'`) hex hover state (`data-hex-hovered="true"` on `.tm-map-building`), gated on `html:not(.tm-dragging-active)`.
- **Portal floating panel tooltips to `document.body`:** Tooltips rendered inline inside player panels get trapped behind `.tm-mobile-nav` (`z-20`) on iPhone WebKit; portal them with `createPortal(..., document.body)` (see `LandscapeTooltip.tsx`).
- **Async `importGameJson` vs. Endgame overlay race:** Because `HistoryStore.importGameJson` is `async` (dynamic `import('@convert/index')`), loading a `Finished` game triggers `App.tsx` to auto-open `'endgame'`. File-open callers (`ImportJsonDialog`, `BookmarkMapOverlay`, `GlobalFileDropHandler`, `TopPanelBar`) must guard `setOverlay('none')` on `state.phase !== 'Finished'` so they never clobber the Endgame Scoreboard.
- **Vite 8 Rolldown chunk splitting & barrel re-export cycles:** Vite 8 uses `build.rolldownOptions.output.codeSplitting.groups` (not deprecated `manualChunks`). Import small leaf constants directly (e.g., `@convert/bookmarklets` in `BookmarkletDialog.tsx` instead of `@convert/index`) to avoid Rolldown `[INEFFECTIVE_CHUNK_OPTIMIZATION]` cycle warnings and keep lazy converter chunks isolated.
- **Single-DOM responsive repositioning for `data-anim-anchor`:** Never duplicate animated sections (`<RoundTilesColumn />`) across portrait/landscape breakpoints; move a single DOM instance with CSS Grid `grid-template-areas` (`.tm-board-layout`) so `data-anim-anchor` IDs remain unique for WAAPI setup flights.
- **iPad Pro 11 landscape (`1194×834`, `pointer: coarse`, `--target-size: 44px`) layout traps:**
  - Inside the ~540px left player panel, multi-column (`sm:grid-cols-3`) `±` stepper rows overflow onto the hex map — keep stepper groups single-column (`grid-cols-1`) with `flex-wrap` rows (see `PlayerPanelView.tsx` `SettingUp` Edit Position & Edit Safe).
  - On the right ~610px board column, gate the 3-column lower shared board (`Cults | Favors/Pass | Keys`) at `2xl:grid-cols-[auto_minmax(0,1fr)_auto]` in `App.tsx` so Key Bank never overlaps Favor Bank on iPad while preserving Godot's 3-column layout on 1920px desktop.
- **Mount cross-tab interactive overlays in `App.tsx`:** Overlays opened from player panel buttons (e.g., `ColorWheelOverlay` driven by `interaction.lookWheelFaction` or auto-opened Fire & Ice / Geologists wheels) should mount at top level in `App.tsx` so they always appear regardless of active iPhone `Board & Map` / `Players` tab.
- **Prettier ignore for Cloudflare build output:** `web/.prettierignore` includes `.cloudflare/` (alongside `dist/` and `.oracle-cache/`) so running `deploy:dry-run` does not cause `format:check` failures.
- **WebKit / iOS Safari bounded-drawer layout gotcha:** Inside a `max-h-[88dvh] overflow-hidden` overlay, `grid-cols-1` with `min-h-0` can let WebKit collapse row 1 so row 2 overlaps row 1's buttons. Use `flex flex-col` with `shrink-0` sections on mobile and switch to `md:grid md:overflow-hidden` at desktop breakpoints (see `BookmarkMapOverlay.tsx`).
- **Visual parity & readability:** Reserve heavy dimming (`opacity-30`) for empty (`count === 0`) bank stacks rather than non-pickable stacks (`FavorTileCard`, `KeyTileCard`), use `frameEdgeColor` (`#d6d0c8`) for dark/black faction rings (e.g. Darklings) on dark slate panels, and show faction-specific spade costs (`1p` Darklings, `4c` Prospectors).
- **Oracle flags & sandbox:** `npm.cmd --prefix web run oracle` requires `BypassSandbox: true` on Windows (runs `dotnet` for C# `ConvertTool` and caches baseline artifacts under gitignored `web/.oracle-cache/`). Use `-- --sample "<pattern>"` for fast single-game checks and `-- --refresh-csharp` after any C# change.
- **Parallel / swarm work on Windows:** Because `web/node_modules` is gitignored, parallel workers sharing `workspace: "inherit"` should keep strictly disjoint file ownership, lock shared contracts/interfaces (and tiny shared primitives like `ui/primitives/`) before fanning out, and run Prettier only on their owned paths instead of global `prettier --write .`. Landing tiny typed module stubs + wiring shared hub files (`App.tsx`, `TopPanelBar.tsx`, `BookmarkMapOverlay.tsx`, barrels, `contracts.ts`, `history-store.ts`) in the coordinator before fanning out workers lets parallel workers run `typecheck`/`lint`/`test` cleanly with zero merge conflicts.
- **`document.startViewTransition()` pitfalls (`view-transitions.ts`, `index.css`, `TopPanelBar.tsx`):**
  - Always set `pointer-events: none` on `::view-transition`, `::view-transition-group(*)`, `::view-transition-image-pair(*)`, `::view-transition-old(*)`, and `::view-transition-new(*)` in `index.css`; otherwise the 180 ms top-layer snapshot blocks immediate clicks and pointer-drags right after a transition.
  - Only wrap pure screen/layout switches (`ChoosingGame` / `ChoosingRoundTiles` / `ChoosingPassTiles` / `ChoosingFactions`, or panel inspect expand/collapse) — **never** wrap `SettingStartingVictoryPoints`, `OrderingTurns`, `SettingUp`, or gameplay confirms, because `startViewTransition(cb)` invokes `cb` asynchronously after snapshotting (leaving immediate post-click DOM probes/drags seeing stale state) and fights `useSetupChoreography` WAAPI flights.
  - Track the active `ViewTransition` and call `activeTransition?.skipTransition()` before starting a new one so rapid clicks never race; call `flushSync()` inside a `try/catch` so React 19 commits synchronously inside the snapshot callback.
  - Guard `supportsViewTransitions()` against Playwright's emulated `iPhone 15` WebKit (`iPhone|iPod` + `OS 1[0-7]_` UA), whose mobile WebKit renderer crashes (`Page crashed`) on `document.startViewTransition()` while real iOS ≤ 17 never shipped View Transitions (real iOS 18+, Desktop Safari 18+, iPad, Chrome/Edge, and Firefox 144+ remain enabled).
- **Share link (`#g=v1.…`) codec & `Move` schema coupling:** `web/src/storage/share-link.ts` packs all 129 `Move` variants as compact positional tuples indexed by `MOVE_TYPES` + bitpacked `GameOptions` and compresses via native `CompressionStream('deflate-raw')` (zero external deps, ~2,500 chars for a 746-move BGA game). **Whenever you add or alter a `Move` variant or `GameOptions` field**, update `share-link.ts` alongside `wire-mapping.ts` (and bump `SHARE_FORMAT_VERSION` if breaking v1 payloads).
- **Pure-core chart time-series performance:** `computeAnalysisSeries` (`web/src/core/record/analysis-series.ts`) samples at turn/round boundaries (~70–120 checkpoints rather than all 600+ moves) and avoids running `previewEndGame` before Round 1 so charts render instantaneously even on full 6-round BGA replays. Keep chart SVG colors legible on dark slate by giving dark factions (`Black`/`Brown`/`Gray`) a subtle light casing stroke.

### Web Commands (run from repo root or inside `web/`)

```powershell
# Refresh typed SVG asset manifest from repo-root assets/
npm.cmd --prefix web run sync:assets

# Typecheck (TypeScript 7.1 native compiler), lint (ESLint 10), and format check
npm.cmd --prefix web run typecheck
npm.cmd --prefix web run lint
npm.cmd --prefix web run format:check

# Run Vitest unit tests (764 tests incl. all 705 ported Core.Tests + art, storage, store, audio & chart suites)
npm.cmd --prefix web run test

# Run the C#-vs-TS 268-game golden oracle (needs BypassSandbox: true; supports -- --sample / --refresh-csharp)
npm.cmd --prefix web run oracle

# Production build (defaults to relative base `./`; override via $env:VITE_BASE='/subpath/')
npm.cmd --prefix web run build

# Playwright E2E across Desktop Chromium (1920x1080), iPad WebKit, and iPhone WebKit (build first; needs BypassSandbox: true)
npm.cmd --prefix web run test:e2e

# Cloudflare Workers Static Assets deploy (config in web/cloudflare.config.ts, custom domain tmcalc.yourstuff.app)
npm.cmd --prefix web run deploy:dry-run
npm.cmd --prefix web run deploy
```

### Polish, Progressive Enhancement & Maintainability (Wave 4 Complete)
All four swarm waves are complete and verified (`typecheck` 0 errors, `lint` 0 errors, `format:check` clean, 742/742 Vitest tests, 268/268 C#-vs-TS oracle games identical, 45/45 Playwright E2E across Desktop Chromium + iPad/iPhone WebKit, 0 `> 500 kB` chunk or Rolldown cycle warnings):
- **Portrait-only full-width board layout (`App.tsx`, `index.css`, `TileBanksView.tsx`):** `.tm-board-layout` keeps side-by-side map + vertical `RoundTilesColumn` in landscape, and inside `@media (orientation: portrait)` switches to a single full-width column (`grid-cols-1`) with a single `<RoundTilesColumn />` reflowed below the map as a compact wrapped horizontal `.tm-round-tiles-list`.
- **Setup tile-flight & screen-fade choreography (`useSetupChoreography.ts`, `anim-anchors.ts`):** Compositor-only WAAPI (`transform`/`opacity`) flights for chosen map miniatures (`setup-map:*` → `map-area`), round tiles (`setup-round-choice:*` ↔ `round-tile:*`), pass tiles (`setup-pass-choice:*` ↔ `pass-tile:*`, with fixed ghost clones on undo), setup screen fades, and player board fade-ins on leaving faction selection, honoring `prefers-reduced-motion: reduce`.
- **File System Access API & desktop ergonomics (`web/src/storage/file-io.ts`, `GlobalFileDropHandler.tsx`, `TopPanelBar.tsx`, `BookmarkMapOverlay.tsx`, `vite.config.ts`):** Unified `openLocalFile` / `saveLocalFile` / `saveAsLocalFile` backed by `HistoryStore` active `FileSystemFileHandle` (`Ctrl/Cmd+S` saves in-place, `Ctrl/Cmd+Shift+S` Save As, `Ctrl/Cmd+O` native open) with Safari-safe 1000 ms deferred `revokeObjectURL` + `<input type="file">` fallback, global window drag-and-drop, PWA `file_handlers` + `window.launchQueue`, and `navigator.storage.persist()` on first autosave.
- **Desktop progressive enhancement & visual polish:** `@media (hover: hover)` hover-transparent map/bank buildings, `SettingUp`/`Starting VP` right-click (`-1`/return) & `Shift`-click (`×10`) shortcuts alongside all touch `±` steppers, auto-closing `BookmarkMapOverlay` on bookmark jump, high-contrast parchment-backed shipping boat icon, tightened iPad `TopPanelBar` wrapping, enriched `CompactPlayerPanel` (mini power bowls, building counts, favor/pass badges), and graphical `<PassTileCard compact />` on active player boards.
- **Code-splitting & modular UI decomposition:** `HistoryStore.importGameJson` dynamically imports `@convert/index` (`93.8 kB` lazy chunk), `App.tsx` lazy-loads `MapSelectScreen` + all 6 overlays (`1.8–8.5 kB` each), and `vite.config.ts` splits `core-engine` (`307.9 kB`), `index` (`306.7 kB`), and `react-vendor` (`217.6 kB`). Monolithic files were split cleanly into focused sub-modules: `HexMapView.tsx` (`2,645 → 377 LOC`), `PlayerPanelView.tsx` (`2,460 → 462 LOC`), and `GatheringLightLayer.tsx` (`1,001 → 225 LOC`).

### Web-Native Upgrades (Wave 5 Complete)
Verified cleanly (`typecheck` 0 errors, `lint` 0 errors, `format:check` clean, 764/764 Vitest tests, 268/268 C#-vs-TS oracle games identical, 54/54 Playwright E2E across Desktop Chromium + iPad/iPhone WebKit, 0 `> 500 kB` chunk or Rolldown cycle warnings):
- **Zero-backend shareable game links (`web/src/storage/share-link.ts`, `HistoryStore`, `App.tsx`, `ShareLinkDialog.tsx`, `SharedGameBanner.tsx`):** `#g=v1.<base64url>` codec using native `CompressionStream('deflate-raw')` / `DecompressionStream('deflate-raw')` (zero WASM/deps; compresses a 746-move BGA sample to 2,500 chars). Supports active-line default mode (cursor, bookmarks, game-line flag) plus optional **"Include alternate branches"** toggle with live char/move counter, clipboard copy + fallback, Web Share API URL & `.tmcalc` file sharing (`navigator.share` / `navigator.canShare`), `#g=` decode on mount/`hashchange` ahead of IndexedDB without overwriting local autosave until a new move is made, and a dismissible `SharedGameBanner`.
- **Interactive pure-SVG game analysis charts (`web/src/core/record/analysis-series.ts`, `AnalysisCharts.tsx`, `ChartsOverlay.tsx`, `EndgameScoreboardDialog.tsx`):** DOM/React-free `computeAnalysisSeries(logEntries, logIndex, currentState)` powering pure inline SVG **VP Trajectory** (Raw vs. Projected Total VP toggle, crosshair readout, clickable round markers jumping directly in `HistoryStore`), **VP Sources Stacked Bar** (matching `computeGameStats` incl. negative power-VP losses), and **Round Economy Sparklines** (Coins/Workers/Priests/Power) — mounted as both the 4th Endgame Scoreboard **"Charts"** tab and a mid-game `ChartsOverlay` from `TopPanelBar` / `BookmarkMapOverlay`.
- **Richer WAAPI feedback, View Transitions & tabletop ergonomics (`view-transitions.ts`, `useBoardFeedback.ts`, `tabletop-sfx.ts`, `TabletopControls.tsx`, `PlayerPowerBowls.tsx`, `PlayerStackView.tsx`, `CultBoardView.tsx`, `index.css`):** Progressive `document.startViewTransition` for setup screen switches and player panel inspect morphs; compositor-only WAAPI power bowl cycle pulses/arcs, crimson `PowerBurned` pulses, 240 ms FLIP cult marker slides, step-10 padlock unlock shimmer (`animAnchorBowl2`, `animAnchorCultPadlock`), and golden `TownFormed` hex bursts (honoring `prefers-reduced-motion: reduce`); muted-by-default zero-asset Web Audio tabletop cues (`localStorage` `tmcalc:sfx-enabled`) and Screen Wake Lock toggle (`tmcalc:wake-lock`, auto-reacquired on `visibilitychange`, cleanly hidden when unsupported).
- **Code-splitting preserved:** `share-link` (28.2 kB), `AnalysisCharts` (16.8 kB), `ShareLinkDialog` (5.4 kB), and `ChartsOverlay` (0.5 kB) all lazy-load cleanly, keeping initial chunks compact (`core-engine` 315.1 kB, `index` 245.8 kB, `react-vendor` 217.6 kB).

### Future Web-Native Platform Roadmap (Post-Wave 5 Ideas)
- **Cloudflare Workers KV short-links (`tmcalc.yourstuff.app/s/<id>`):** Optional server-backed short URLs for very large multi-branch analysis trees that exceed ~4,000 chars even with `#g=v1.` compression.
- **Cross-device syncing & live multiplayer analysis:** Integrate `drive-kv` (OPFS + gzip + Google Drive `appDataFolder`) for zero-backend personal game library & autosave sync across desktop/iPad/iPhone, or Cloudflare Workers + D1/R2/Durable Objects for shared analysis rooms and live spectator links.
