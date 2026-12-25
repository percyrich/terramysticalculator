# Agent Instructions — Terra Mysticalculator

This repository is a fork of **Terra Mysticalculator**, a desktop Terra Mystica rules engine and board app built in **C# / .NET** and **Godot 4.7.1 (.NET edition)**. The goal of this fork is to convert the app into a **web app** while preserving full rules fidelity and visual/UX parity with the existing Godot client.

---

## Architecture & Key Docs

Start with these existing repo docs for the full architecture:
- `README.md` — full feature list, rules notes, file formats, and design principles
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
  - Blocking modals (`NotesDialog`, `EndgameScoreboardDialog`, `ImportJsonDialog`, `BookmarkletDialog`) share `ModalDialog.tsx` using native `<dialog>` + `showModal()`, `closedby="any"` + Safari pointer outside-rect fallback, and `overscroll-behavior: contain` on `dialog:modal` & `::backdrop`.

### Web Gotchas & Workflow Tips
- **Always invoke Vitest/Prettier/ESLint via `npm.cmd --prefix web` (never bare `npx vitest` from repo root):** Running Vitest from the repository root creates a stray untracked `node_modules/.vite/vitest/` folder at repo root (`.gitignore` only ignores `web/node_modules/`).
- **Prettier path resolution & LF endings on Windows:** `npm.cmd --prefix web exec prettier -- --write <paths>` resolves `<paths>` against your current working directory (repo root), not `web/` — use `Push-Location web; npx.cmd prettier --write src/...; Pop-Location` or pass `web/src/...`. Because `.prettierrc.json` enforces `"endOfLine": "lf"`, always run `npm.cmd --prefix web run format:check` after creating new files on Windows.
- **ESLint & TS 7.1 rules:** Relative imports must omit `.ts`/`.tsx`/`.js` extensions, type-only imports must use `import type`, and `tsconfig.json` enforces `strict: true` + `noUncheckedIndexedAccess: true`.
- **Playwright E2E (`test:e2e`) tips:**
  - `App.tsx` restores IndexedDB autosave on mount unless `?fresh=1` is in the URL — navigate to `/?fresh=1` in E2E tests for deterministic initial state.
  - `playwright.config.ts` serves the built bundle via `vite preview`, so run `npm.cmd --prefix web run build` before `test:e2e` (and use `BypassSandbox: true` on Windows for local port binding + browser launch).
  - Test against all 3 configured projects (`desktop-chromium`, `ipad-webkit`, `iphone-webkit`); `smoke.spec.ts` and `app-flow.spec.ts` currently cover 9 E2E checks total.
- **WebKit / iOS Safari bounded-drawer layout gotcha:** Inside a `max-h-[88dvh] overflow-hidden` overlay, `grid-cols-1` with `min-h-0` can let WebKit collapse row 1 so row 2 overlaps row 1's buttons. Use `flex flex-col` with `shrink-0` sections on mobile and switch to `md:grid md:overflow-hidden` at desktop breakpoints (see `BookmarkMapOverlay.tsx`).
- **Visual parity & readability:** Reserve heavy dimming (`opacity-30`) for empty (`count === 0`) bank stacks rather than non-pickable stacks (`FavorTileCard`, `KeyTileCard`), use `frameEdgeColor` (`#d6d0c8`) for dark/black faction rings (e.g. Darklings) on dark slate panels, and show faction-specific spade costs (`1p` Darklings, `4c` Prospectors).
- **Oracle flags & sandbox:** `npm.cmd --prefix web run oracle` requires `BypassSandbox: true` on Windows (runs `dotnet` for C# `ConvertTool` and caches baseline artifacts under gitignored `web/.oracle-cache/`). Use `-- --sample "<pattern>"` for fast single-game checks and `-- --refresh-csharp` after any C# change.
- **Parallel / swarm work on Windows:** Because `web/node_modules` is gitignored, parallel workers sharing `workspace: "inherit"` should keep strictly disjoint file ownership, lock shared contracts/interfaces (and tiny shared primitives like `ui/primitives/`) before fanning out, and run Prettier only on their owned paths instead of global `prettier --write .`.

### Web Commands (run from repo root or inside `web/`)

```powershell
# Refresh typed SVG asset manifest from repo-root assets/
npm.cmd --prefix web run sync:assets

# Typecheck (TypeScript 7.1 native compiler), lint (ESLint 10), and format check
npm.cmd --prefix web run typecheck
npm.cmd --prefix web run lint
npm.cmd --prefix web run format:check

# Run Vitest unit tests (730 tests incl. all 705 ported Core.Tests + art & store suites)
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
