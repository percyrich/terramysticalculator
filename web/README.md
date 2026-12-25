# Terra Mysticalculator — Web App (`web/`)

A pure-TypeScript, offline-capable web port of **Terra Mysticalculator** built with **React 19, Vite 8, TypeScript 7.1, Tailwind CSS v4, native SVG, and Web Animations API**, deployed on **Cloudflare Workers Static Assets** ([`tmcalc.yourstuff.app`](https://tmcalc.yourstuff.app)).

It preserves **100% rules fidelity** and **bidirectional save/map compatibility** (`.tmcalc`, `.tmmap`, and BGA/Snellman `.json` exports) with the original C# / Godot desktop application while adding responsive Desktop/iPad/iPhone layouts, touch-first controls, instant zero-install loading, and offline PWA support.

---

## Executive Summary

| Metric                            | Value                                                                                                                                                                                                                                                                                                                             |
| :-------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Rules & Expansion Parity**      | Base game, Mini-expansions, Fire & Ice (6 factions + 4 final scoring tiles), all 3 Special Landscape sets (Official, 더 IKM, Nafghar), all 20 BGA Fan Factions (40 factions total), Calculator mode, Edit Position mode, Custom Map Editor, BGA & Snellman replay import                                                          |
| **Rules Verification**            | **742 / 742** Vitest unit tests (including all **705** ported C# `Core.Tests` + art, storage & store parity suites) + **268 / 268** real BGA/Snellman sample games verified identically against C# `ConvertTool` via `npm run oracle` (247/253 BGA, 14/15 Snellman, exact VPs & bidirectional `.tmcalc` round-trips)              |
| **Browser & Device Verification** | **45 / 45** Playwright E2E tests across Desktop Chromium (`1920×1080`), iPad Pro 11 landscape WebKit, and iPhone 15 WebKit (including portrait layout, real pointer-drag, setup choreography & PWA checks)                                                                                                                        |
| **Production Bundle Size**        | Code-split initial load (**~247 kB gzipped** across `react-vendor` 68 kB + `index` 80 kB + `core-engine` 88 kB + CSS 12 kB; zero `> 500 kB` chunk warnings); BGA/Snellman `@convert/*` (28 kB gz) and all overlays/map editor lazy-load via `React.lazy` / `import()`; ~5 MB of shared SVGs lazy-load with CacheFirst PWA caching |
| **Build & Test Speed**            | TypeScript 7.1 native typecheck + Vite 8 Rolldown build in **~275 ms**; full 742-test Vitest suite in **~3.0 s**                                                                                                                                                                                                                  |
| **Deployment**                    | Zero-backend static SPA + installable PWA on Cloudflare Workers Static Assets (`web/cloudflare.config.ts`), supporting both root (`/`) and subpath (`VITE_BASE=/subpath/`) deployments                                                                                                                                            |

### Quick Start

Run from the repository root (`npm.cmd` in Windows PowerShell avoids `npm.ps1` execution-policy blocks) or omit `--prefix web` inside `web/`:

```powershell
npm.cmd --prefix web install          # Install dependencies
npm.cmd --prefix web run dev          # Start Vite dev server (http://localhost:5173)
npm.cmd --prefix web run typecheck    # TypeScript 7.1 native compiler check
npm.cmd --prefix web run lint         # ESLint 10 + architectural boundary checks
npm.cmd --prefix web run test         # Run all 742 Vitest unit tests
npm.cmd --prefix web run oracle       # Run the 268-game C#-vs-TS golden oracle
npm.cmd --prefix web run build        # Production SPA + PWA build into web/dist/
npm.cmd --prefix web run test:e2e     # Playwright E2E (Chromium + iPad/iPhone WebKit)
npm.cmd --prefix web run deploy       # Build & deploy to Cloudflare Workers (tmcalc.yourstuff.app)
```

---

## Major Differences & Bonuses vs. the C# / Godot App

| Area                       | C# / Godot Desktop (`tm-calc`)                                                                                      | Web App (`web/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :------------------------- | :------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Distribution & Size**    | Native desktop executable (~60–100 MB with .NET/Godot runtime), Windows/macOS exports                               | Zero-install URL + installable offline PWA (~247 kB gzipped code-split initial shell; `@convert/*` & overlays lazy-loaded); runs on desktop, iPad, iPhone, Android, Linux                                                                                                                                                                                                                                                                                           |
| **Layout & Autolayout**    | Fixed `1920×1080` canvas scaled via `canvas_items` / `expand`                                                       | **Responsive CSS Grid / Flexbox autolayout**: mirrors Godot's 2-column layout on `1920×1080` desktop, adapts lower shared banks cleanly on `1194×834` iPad landscape, gives `HexMapView` **100% width in portrait** (repositioning `RoundTilesColumn` beside the lower tile banks via CSS Grid `grid-template-areas`), and switches below `861px` (iPhone) to a sticky `Board & Map` / `Players` tab bar with safe-area insets (`100dvh`, `env(safe-area-inset-*)`) |
| **Input & Touch Support**  | Mouse drag-and-drop, hover tooltips, right-click (`-1` / return), `Shift`-click (`×10`), desktop keyboard shortcuts | **Unified Pointer Events + Desktop Progressive Enhancement**: every piece supports **both** drag-and-drop and tap-to-select + tap-destination; touch `±` steppers and `"i"` toggletips + long-press work on iOS (`44×44 px` touch targets on `pointer: coarse`), **while desktop mouse users keep** hover-transparent map buildings, right-click `-1`/return, `Shift`-click `×10`, and shortcuts (`Ctrl+Z/Y/S/Shift+S/O`, `B`, `M`, `L`, `Esc`)                     |
| **Rendering & Art**        | Procedural `Svg.cs` strings rasterized to `ImageTexture` at startup; 2D Godot nodes & `Tween`s                      | **Native inline SVG + HTML/CSS + Web Animations API** (no Three.js / WebGL): crisp Retina vector scaling at any zoom, zero rasterization lag, zero `dangerouslySetInnerHTML`, compositor-only FLIP piece slides, setup tile-flight & board fade choreography (`useSetupChoreography`), and VP orb flights honoring `prefers-reduced-motion`                                                                                                                         |
| **Shared SVG Assets**      | Embeds `../assets/**/*.svg` at compile time via `<EmbeddedResource>`                                                | Serves `../assets/` in dev and copies to `dist/assets/` on build via `sharedSvgAssetsPlugin`, lazy-loading all 93 portrait/landscape SVGs on demand with Workbox `CacheFirst` caching                                                                                                                                                                                                                                                                               |
| **Persistence & Files**    | `user://autosave.tmcalc` on local disk + native `FileDialog`                                                        | 2-second debounced **IndexedDB** autosave (`navigator.storage.persist()` requested on first save) + **File System Access API** (in-place `Ctrl+S` save & `Ctrl+Shift+S` Save As on Chromium/Edge, seamless deferred-revoke download fallback on Safari/iOS) + global window file drag-and-drop + PWA OS `file_handlers` for `.tmcalc` / `.tmmap`                                                                                                                    |
| **Spelling & Wire Format** | Australian/British spelling (`Colour`, `Favour`, `Centre`) throughout code and JSON                                 | **American spelling** (`color`, `favor`, `center`) across TypeScript & UI; bidirectional British wire mapping isolated in [`wire-mapping.ts`](src/core/moves/wire-mapping.ts) so `.tmcalc` & `.tmmap` files stay 100% compatible                                                                                                                                                                                                                                    |
| **Deployment**             | GitHub Release binaries                                                                                             | One-command Cloudflare Workers Static Assets deploy (`npm run deploy` → `tmcalc.yourstuff.app`) + configurable `VITE_BASE` for subpath hosting (e.g. GitHub Pages)                                                                                                                                                                                                                                                                                                  |

---

## Architecture Diagrams

> **Tip:** On GitHub and Mermaid-enabled Markdown viewers, nodes in the architecture diagrams below are clickable. Each diagram is also paired with direct links for viewers that render static diagrams.

### 1. Module Layers & Dependency Boundaries

ESLint ([`eslint.config.js`](eslint.config.js)) strictly enforces one-way dependencies: `src/core/` and `src/convert/` are 100% React-free and DOM-free so they run identically in Node (`vitest`, `oracle.mjs`) and the browser.

```mermaid
flowchart TD
    UI["src/ui/<br/>React 19 + SVG + CSS + WAAPI"] --> Store["src/store/<br/>HistoryStore & InteractionStore"]
    UI --> Art["src/art/<br/>Procedural SVG & Palette"]
    UI --> Storage["src/storage/<br/>IndexedDB & File I/O"]
    UI --> Convert["src/convert/<br/>BGA & Snellman Converters"]
    Store --> Core["src/core/<br/>Pure TS Rules Engine"]
    Store --> Storage
    Store --> Convert
    Convert --> Core
    Art --> Assets["../assets/<br/>93 Shared SVGs"]

    click UI "src/ui" "Open web/src/ui"
    click Store "src/store" "Open web/src/store"
    click Art "src/art" "Open web/src/art"
    click Storage "src/storage/autosave.ts" "Open web/src/storage/autosave.ts"
    click Convert "src/convert" "Open web/src/convert"
    click Core "src/core" "Open web/src/core"
    click Assets "../assets" "Open shared repo-root assets/"
```

**Direct layer links:** [`src/core/`](src/core) · [`src/convert/`](src/convert) · [`src/art/`](src/art) · [`src/store/`](src/store) · [`src/storage/`](src/storage) · [`src/ui/`](src/ui) · [`../assets/`](../assets)

### 2. Unidirectional Move, State & Animation Flow

Just like Godot's `Main.cs` → `Rules.Apply` → `Render`, the UI never mutates game state directly. Every legal destination highlight is computed by probing `applyMove(state, candidateMove)`.

```mermaid
flowchart LR
    Input["Pointer / Tap / Keyboard<br/>(HexMap, Panels, Tiles, TopPanel)"] --> Interaction["InteractionStore<br/>(Drag, Selection, Color Wheel,<br/>Fan-Faction Multi-Step Drafts)"]
    Input --> Dispatch["HistoryStore.dispatch(move)"]
    Interaction --> Dispatch
    Dispatch --> Rules["core/rules/applyMove(state, move)"]
    Rules -->|Refused| Note["TopPanel Note<br/>(Issue message)"]
    Rules -->|Accepted| History["core/record/History<br/>(Immutable GameState Tree +<br/>GameEvent[] + Transition)"]
    History --> Render["React 19 Re-render<br/>(useSyncExternalStore)"]
    History --> Anim["usePieceSlides + useSetupChoreography +<br/>GatheringLightLayer (WAAPI)"]
    History --> Autosave["storage/autosave.ts & file-io.ts<br/>(IndexedDB + File System Access API)"]

    click Interaction "src/store/interaction-store.ts" "Open InteractionStore"
    click Dispatch "src/store/history-store.ts" "Open HistoryStore"
    click Rules "src/core/rules/rules.ts" "Open rules.ts"
    click History "src/core/record/history.ts" "Open history.ts"
    click Anim "src/ui/animations/GatheringLightLayer.tsx" "Open GatheringLightLayer"
    click Autosave "src/storage/autosave.ts" "Open autosave.ts"
```

### 3. Shared Assets & Cross-Engine Oracle Pipeline

Both applications share the same committed SVG artwork and verify rules parity against the same 268 recorded games.

```mermaid
flowchart LR
    SVGs["../assets/*.svg<br/>(40 Portraits, 20 Official,<br/>33 Fan Landscapes)"] --> GodotRes["tm-calc/TMCalc.csproj<br/>EmbeddedResource + SvgAssets.cs"]
    SVGs --> VitePlugin["web/vite.config.ts<br/>sharedSvgAssetsPlugin"]
    SVGs --> Manifest["scripts/generate-asset-manifest.mjs<br/>-> src/art/asset-manifest.ts"]

    Samples["../GameConvert/samples/<br/>(268 BGA + Snellman JSONs)"] --> CSConvert["C# ConvertTool + Core"]
    Samples --> TSConvert["TS src/convert/ + src/core/"]
    CSConvert --> Oracle["web/scripts/oracle.mjs<br/>Asserts Identical Stop Move,<br/>Final VP & .tmcalc Round-Trip"]
    TSConvert --> Oracle

    click SVGs "../assets" "Open shared assets/"
    click GodotRes "../tm-calc/scripts/Art/SvgAssets.cs" "Open SvgAssets.cs"
    click VitePlugin "vite.config.ts" "Open vite.config.ts"
    click Manifest "scripts/generate-asset-manifest.mjs" "Open generate-asset-manifest.mjs"
    click Oracle "scripts/oracle.mjs" "Open oracle.mjs"
```

---

## Developer Guide (For C# / Godot Contributors)

If you already know your way around `Core/`, `GameConvert/`, and `tm-calc/`, this section maps familiar concepts, workflows, and files directly to their TypeScript equivalents.

### How Workflows Change

| Task                                       | C# / Godot Workflow                                                                     | Web Workflow (`web/`)                                                                                                                                                          |
| :----------------------------------------- | :-------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Run the app locally**                    | Open `tm-calc/project.godot` in Godot 4.7 (.NET), press `F5`                            | `npm.cmd --prefix web run dev` (hot reload at `http://localhost:5173`)                                                                                                         |
| **Run rules unit tests**                   | `dotnet test Core.Tests\Core.Tests.csproj` (705 tests)                                  | `npm.cmd --prefix web run test` (742 Vitest tests, ~3.0 s)                                                                                                                     |
| **Typecheck & compile**                    | `dotnet build tm-calc\TMCalc.csproj`                                                    | `npm.cmd --prefix web run typecheck` (TS 7.1) & `npm.cmd --prefix web run build`                                                                                               |
| **Verify against 268 BGA/Snellman games**  | `run-convert-all.bat GameConvert\samples`                                               | `npm.cmd --prefix web run oracle` (runs both C# and TS and diffs every game; use `-- --sample "<pattern>"` for one game, `-- --refresh-csharp` after C# edits)                 |
| **Edit layout, spacing, or colors**        | Change `[Export]` Inspector properties in `tm-calc/scenes/*.tscn` and `MainSettings.cs` | Edit Tailwind classes / CSS tokens in [`src/index.css`](src/index.css), [`src/art/palette.ts`](src/art/palette.ts), or TSX components — no hidden `.tscn` serialized overrides |
| **Add or update a portrait/landscape SVG** | Drop `.svg` into `assets/{portraits,landscapes,fan-landscapes}/` and rebuild Godot      | Drop `.svg` into the **same** `assets/` folder and run `npm.cmd --prefix web run sync:assets` (runs automatically on `predev`/`prebuild`/`pretest`)                            |
| **Visual / UI verification**               | `tools\screenshot.ps1` (launches Godot briefly and saves PNG)                           | `npm.cmd --prefix web run test:e2e` (Playwright across Desktop Chromium, iPad WebKit, and iPhone WebKit; use `/?fresh=1` to bypass IndexedDB autosave)                         |

### How Code & Coding Patterns Differ

1. **No Partial Classes — Modular ES Files & React Components:**
   - C# spreads `Rules` across 21 `partial class Rules` files and `Main` across 39 `partial class Main` files.
   - TypeScript uses standard ES modules: `src/core/rules/*.ts` exports named functions aggregated in [`src/core/rules/index.ts`](src/core/rules/index.ts) (also exposed as a `Rules` namespace object for familiar call sites like `Rules.legalDestinations(...)`), and `Main*.cs` is decomposed into focused React components under `src/ui/` plus two tiny stores in `src/store/`.

2. **Immutable Records & `ValueList<T>` → Plain Readonly Objects & Arrays:**
   - C# `state with { Round = state.Round + 1 }` becomes `{ ...state, round: state.round + 1 }`.
   - C# `ValueList<T>` value-equality lists become plain `readonly T[]` arrays with explicit structural equality helpers in [`src/core/record/history.ts`](src/core/record/history.ts) (used for history deduplication and returning to the game line).
   - `tsconfig.json` enables `strict: true` and `noUncheckedIndexedAccess: true` — indexing an array returns `T | undefined`, eliminating silent out-of-bounds bugs.

3. **Enums & Bitmasks:**
   - C# `enum`s are ported as **string union types** paired with `as const` ordered arrays (e.g., `FACTION_LIST`, `FACTION_INDEX`, `TRACKS`, `TERRAIN_WHEEL`, `PHASES` in [`src/core/data/enums.ts`](src/core/data/enums.ts)).
   - `[Flags] enum LandscapeOffer` stays a numeric bitmask with explicit `hasOffer`, `addOffer`, and `removeOffer` helpers.
   - `Move` (129 variants, discriminated on `$type`) and `GameEvent` (66 variants, discriminated on `kind`) use exhaustive TypeScript discriminated unions.

4. **American Spelling in Code, British Spelling on the `.tmcalc` Wire:**
   - All TypeScript types, fields, and UI strings use American spelling (`TakeFavor`, `EditFavor`, `PlayerColor: 'Gray'`, `LandscapeOffer.CovenantFavor`, `PowerSource: 'NeighboringBuild'`, `PointsArea: 'Favor'`). Note: canonical faction ID `TimeTravellers` is kept exact.
   - [`src/core/moves/wire-mapping.ts`](src/core/moves/wire-mapping.ts) handles bidirectional PascalCase/British ↔ camelCase/American translation exclusively inside [`save-game.ts`](src/core/record/save-game.ts) and [`map-file.ts`](src/core/record/map-file.ts). **Whenever you add a new `Move` or enum value that differs in spelling from C#, register it in `wire-mapping.ts`.**

5. **Two Clean Stores (`HistoryStore` vs. `InteractionStore`):**
   - [`HistoryStore`](src/store/history-store.ts) wraps `Core`'s mutable `History` tree and exposes immutable `HistorySnapshot` objects via React 19's `useSyncExternalStore` (zero external state library). It also records `lastTransition` (`kind`, `before`, `after`, `move`, `events`, `revision`) so animations trigger on `dispatch`/`redo` and cancel immediately on `undo`/`jump`/`load`.
   - [`InteractionStore`](src/store/interaction-store.ts) holds all ephemeral UI state that never belongs in `GameState` (current drag/tap selection, color wheel state, inspected player panel, active overlay, two-sided landscape flips, fan-faction multi-step drafts, custom map brush undo/redo, and `inFlightResources` offsets while VP orbs are flying).

6. **Procedural Art Without Texture Rasterization:**
   - Instead of `Svg.cs` building XML strings for Godot to rasterize into `ImageTexture`, [`src/art/icons.ts`](src/art/icons.ts) exports 60 declarative `SvgShape` trees rendered safely via [`IconSvg.tsx`](src/ui/primitives/IconSvg.tsx) (no `dangerouslySetInnerHTML`), [`src/art/pieces.ts`](src/art/pieces.ts) memoizes the exact 3D-projected isometric piece polygons rendered by [`PieceSvg.tsx`](src/ui/primitives/PieceSvg.tsx), and [`src/art/hex-geometry.ts`](src/art/hex-geometry.ts) computes pointy-top hex vertices, all 64 sand-banked river patterns, and bridge transforms directly for inline `<svg>`.

7. **TypeScript 7.1 + ESLint 10 Dual-Install Trick:**
   - `typescript-eslint` currently requires TypeScript 6's JS programmatic compiler API, while TypeScript 7.1 is the native Go compiler.
   - [`web/package.json`](package.json) solves this by installing `"@typescript/native": "npm:typescript@^7.1.2"` alongside `"typescript": "npm:typescript@^6.0.0"`. Because `@typescript/native` resolves first for `.bin/tsc`, `npm run typecheck` runs native TS 7.1 while `npm run lint` runs ESLint 10 cleanly.

---

### Where Did Everything Move? (C# / Godot → Web Map)

#### 1. Rules Engine (`Core/` → `web/src/core/`)

| C# (`Core/`)                                                                                                         | Web (`web/src/core/`)                                                                                                                                                                                                                                                                                                            | Notes                                                                                                                                                                                              |
| :------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Data/Config.cs`, `Enums.cs`, `Factions.cs`, `Buildings.cs`                                                          | [`data/config.ts`](src/core/data/config.ts), [`data/enums.ts`](src/core/data/enums.ts), [`data/factions.ts`](src/core/data/factions.ts), [`data/buildings.ts`](src/core/data/buildings.ts)                                                                                                                                       | 1:1 data tables for all 40 factions                                                                                                                                                                |
| `Data/Favours.cs`, `KeyTiles.cs`, `PassTiles.cs`, `RoundTiles.cs`, `PowerActions.cs`, `BonusActions.cs`              | [`data/favors.ts`](src/core/data/favors.ts), [`data/key-tiles.ts`](src/core/data/key-tiles.ts), [`data/pass-tiles.ts`](src/core/data/pass-tiles.ts), [`data/round-tiles.ts`](src/core/data/round-tiles.ts), [`data/power-actions.ts`](src/core/data/power-actions.ts), [`data/bonus-actions.ts`](src/core/data/bonus-actions.ts) | Tile & action definitions                                                                                                                                                                          |
| `Data/Landscapes.cs`, `LandscapeSets.cs`, `LandscapeTexts.cs`                                                        | [`data/landscapes.ts`](src/core/data/landscapes.ts), [`data/landscape-sets.ts`](src/core/data/landscape-sets.ts), [`data/landscape-texts.ts`](src/core/data/landscape-texts.ts)                                                                                                                                                  | Official, 더 IKM, and Nafghar sets + tooltip copy                                                                                                                                                  |
| `Data/Terrains.cs`, `Maps.cs`, `MapLayout.cs`                                                                        | [`data/terrains.ts`](src/core/data/terrains.ts), [`data/maps.ts`](src/core/data/maps.ts), [`data/map-layout.ts`](src/core/data/map-layout.ts)                                                                                                                                                                                    | Terrain wheel, 6 built-in maps, hex neighbor math                                                                                                                                                  |
| `State/*.cs` (`GameState`, `PlayerState`, `Power`, `Piece`, `Cost`, `Income`, `GameOptions`, `GameStateParts`)       | [`state/`](src/core/state) (`game-state.ts`, `player-state.ts`, `power.ts`, `piece.ts`, `cost.ts`, `income.ts`, `game-options.ts`, `game-state-parts.ts`)                                                                                                                                                                        | Immutable state records (no `ValueList.cs` needed)                                                                                                                                                 |
| `Moves/Moves.cs` + `Moves.LandscapeSets.cs`                                                                          | [`moves/moves.ts`](src/core/moves/moves.ts) + [`moves/wire-mapping.ts`](src/core/moves/wire-mapping.ts)                                                                                                                                                                                                                          | All 129 moves + British/American `.tmcalc` wire codec                                                                                                                                              |
| `Moves/GameEvents.cs`, `MoveResult.cs`, `Destinations.cs`                                                            | [`moves/game-events.ts`](src/core/moves/game-events.ts), [`moves/move-result.ts`](src/core/moves/move-result.ts), [`moves/destinations.ts`](src/core/moves/destinations.ts)                                                                                                                                                      | 66 event variants, result envelope, destination descriptors                                                                                                                                        |
| `Rules/Rules.cs` + 20 `Rules.*.cs` partials                                                                          | [`rules/rules.ts`](src/core/rules/rules.ts) + 20 topic modules in [`rules/`](src/core/rules)                                                                                                                                                                                                                                     | 1:1 module split (`building.ts`, `cults.ts`, `fan-factions.ts`, `landscapes*.ts`, `edit-position.ts`, etc.). Note: `rules/power.ts`'s `gainPower` re-exports at `@core/index` as `gainPlayerPower` |
| `Record/*.cs` (`History`, `SaveGame`, `SaveMigration`, `GameLog`, `EndGame`, `FinalScoring`, `GameStats`, `MapFile`) | [`record/`](src/core/record) (`history.ts`, `save-game.ts`, `save-migration.ts`, `game-log.ts`, `end-game.ts`, `final-scoring.ts`, `game-stats.ts`, `map-file.ts`)                                                                                                                                                               | Full branching timeline, v1→v2 save migration, logs & stats                                                                                                                                        |
| `Core.Tests/*.cs` (705 xUnit tests)                                                                                  | [`src/core/__tests__/*.test.ts`](src/core/__tests__) (40 Vitest suites)                                                                                                                                                                                                                                                          | 1:1 ported rules test coverage                                                                                                                                                                     |

#### 2. Game Converters (`GameConvert/` & `ConvertTool/` → `web/src/convert/` & `web/scripts/`)

| C# (`GameConvert/`, `ConvertTool/`)                                               | Web (`web/src/convert/`, `web/scripts/`)                                                                                                                                                                                   | Notes                                                                                   |
| :-------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| `GameConversion.cs`, `GameConverter.cs`, `ConversionResult.cs`, `Bookmarklets.cs` | [`game-conversion.ts`](src/convert/game-conversion.ts), [`game-converter.ts`](src/convert/game-converter.ts), [`conversion-result.ts`](src/convert/conversion-result.ts), [`bookmarklets.ts`](src/convert/bookmarklets.ts) | Browser- and Node-safe, zero DOM dependencies                                           |
| `GameConvert/Bga/*.cs`                                                            | [`src/convert/bga/`](src/convert/bga)                                                                                                                                                                                      | Exact mirror (`bga-converter*.ts`, `bga-game.ts`, `bga-tables.ts`, `material-check.ts`) |
| `GameConvert/Snellman/*.cs`                                                       | [`src/convert/snellman/`](src/convert/snellman)                                                                                                                                                                            | Exact mirror (`snellman-converter*.ts`, `snellman-game.ts`, `snellman-tables.ts`)       |
| `ConvertTool/Program.cs` + `run-convert-all.bat`                                  | [`scripts/oracle.mjs`](scripts/oracle.mjs)                                                                                                                                                                                 | Runs C# vs TS across all 268 sample games and asserts parity                            |

#### 3. Procedural Art & Shared Assets (`tm-calc/scripts/Art/` → `assets/` + `web/src/art/`)

| C# (`tm-calc/scripts/Art/`)                                   | Web (`web/src/art/` & `assets/`)                                                                                            | Notes                                                     |
| :------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| `PortraitArt.cs` + `LandscapeArt.cs` + `SvgAssets.cs`         | [`../assets/`](../assets) + [`art/asset-manifest.ts`](src/art/asset-manifest.ts) + [`art/tile-art.ts`](src/art/tile-art.ts) | 93 standalone SVGs shared by both Godot and Web           |
| `Art.cs`, `TopPanelArt.cs`, `HighlightArt.cs`, `TextStyle.cs` | [`art/palette.ts`](src/art/palette.ts) + [`src/index.css`](src/index.css)                                                   | Godot palette, bevel/shade helpers, stone frame tokens    |
| `HexArt.cs`                                                   | [`art/hex-geometry.ts`](src/art/hex-geometry.ts)                                                                            | Pointy-top hex math, 64 river sand-bank patterns, bridges |
| `PieceArt.cs`, `DrawnPieceTexture.cs`                         | [`art/pieces.ts`](src/art/pieces.ts) + [`ui/primitives/PieceSvg.tsx`](src/ui/primitives/PieceSvg.tsx)                       | Memoized 3D-projected isometric piece geometry            |
| `IconArt*.cs`, `CultArt.cs`, `FactionBoardArt.cs`, `Svg.cs`   | [`art/icons.ts`](src/art/icons.ts) + [`ui/primitives/IconSvg.tsx`](src/ui/primitives/IconSvg.tsx)                           | 60 declarative vector icons (zero HTML string injection)  |

#### 4. UI, Input, Setup, Overlays & Animations (`tm-calc/scripts/` → `web/src/{store,storage,ui}/`)

| C# (`tm-calc/scripts/`)                                                                                                                                  | Web (`web/src/`)                                                                                                                                                                                                                                                                                                                           | Notes                                                                                                                                                         |
| :------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Main/Main.cs`, `MainHistory.cs`, `MainStepButton.cs`                                                                                                    | [`ui/App.tsx`](src/ui/App.tsx), [`store/history-store.ts`](src/store/history-store.ts), [`store/instructions.ts`](src/store/instructions.ts)                                                                                                                                                                                               | Root layout, history store, top-line prompts, stack order                                                                                                     |
| `Main/MainInput.cs`, `MainModes.cs`                                                                                                                      | [`store/interaction-store.ts`](src/store/interaction-store.ts) + [`ui/board/DragGhost.tsx`](src/ui/board/DragGhost.tsx)                                                                                                                                                                                                                    | Unified drag-and-drop & tap-to-select Pointer Events                                                                                                          |
| `Main/MainSaveLoad.cs`                                                                                                                                   | [`storage/autosave.ts`](src/storage/autosave.ts), [`storage/file-io.ts`](src/storage/file-io.ts), [`ui/chrome/GlobalFileDropHandler.tsx`](src/ui/chrome/GlobalFileDropHandler.tsx)                                                                                                                                                         | 2s debounced IndexedDB autosave, File System Access API (`Ctrl+S` in-place / `Ctrl+Shift+S` Save As), Safari fallback, window drag-drop & PWA `file_handlers` |
| `Main/MainSetupScreens.cs`, `MainGameSelect.cs`, `MainMaps.cs`, `MainCustomMap.cs`, `MainFactions.cs`                                                    | [`ui/setup/`](src/ui/setup) (`GameSelectScreen`, `MapSelectScreen`, `RoundTileSelectScreen`, `PassTileSelectScreen`, `FactionSelectScreen`) + [`ui/animations/useSetupChoreography.ts`](src/ui/animations/useSetupChoreography.ts)                                                                                                         | Setup wizard, WAAPI map/round/pass tile flights & board fade-in, interactive pointer-drag Custom Map Editor                                                   |
| `Board/MapView.cs`, `MainHexes.cs`, `MainTownsAndPower.cs`, `MainUpgrades.cs`, `MainFanFactionsOnMap.cs`, `MainFanFactionsEmberGeologistsChangelings.cs` | [`ui/board/HexMapView.tsx`](src/ui/board/HexMapView.tsx) + modular layers (`HexMapTerrainLayer`, `HexMapBridgeLayer`, `HexMapBuildingsLayer`, `HexMapOverlaysLayer`, `HexMapMenus`, `useHexMapInteraction`)                                                                                                                                | Interactive SVG map, hover-transparent buildings, bridges, upgrades, lava, Wyrm tokens, power offers, Edit Position                                           |
| `Board/ColourWheel.cs`, `MainFireAndIce.cs`                                                                                                              | [`ui/board/ColorWheelOverlay.tsx`](src/ui/board/ColorWheelOverlay.tsx)                                                                                                                                                                                                                                                                     | Hex transforms + Riverwalkers/Shapeshifters/Geologists/Changelings wheels                                                                                     |
| `Board/CultTrackView.cs`, `PriestZoneView.cs`, `MainCults.cs`                                                                                            | [`ui/board/CultBoardView.tsx`](src/ui/board/CultBoardView.tsx)                                                                                                                                                                                                                                                                             | 4 cult tracks, padlocks, markers, expandable priest zones                                                                                                     |
| `PlayerPanel/*.cs`, `MainPower.cs`, `MainBonusActions.cs`, `MainScorePreview.cs`, `MainSafeEditor.cs`, `MainLandscapes*.cs`, `MainFanFactions.cs`        | [`ui/panels/`](src/ui/panels) (`PlayerStackView`, `PlayerPanelView`, `CompactPlayerPanel`, `PlayerPanelHeader`, `PlayerResourcesRow`, `PlayerPowerBowls`, `PlayerBuildingsBank`, `PlayerOwnedTilesRow`, `PlayerFanControls`, `PlayerEditPositionSection`, `PlayerSafeEditor`, `PlayerButton`, `LandscapeTooltip`, `LandscapeChoiceDialog`) | Open/compact/inspect boards, mini bowls/buildings, graphical owned `PassTileCard`, Safe editor, landscape flip & portaled tooltips                            |
| `Main/MainCalculatorGain.cs`, `MainNeutral.cs`, `Board/NeutralBank.cs`                                                                                   | [`ui/panels/CalculatorGainBar.tsx`](src/ui/panels/CalculatorGainBar.tsx), [`ui/panels/NeutralBankPanel.tsx`](src/ui/panels/NeutralBankPanel.tsx)                                                                                                                                                                                           | Calculator `+1` bar & purple neutral bank                                                                                                                     |
| `Tiles/*.cs`, `MainTiles.cs`                                                                                                                             | [`ui/tiles/`](src/ui/tiles) (`RoundTileCard`, `PassTileCard`, `PowerActionCard`, `FavorTileCard`, `KeyTileCard`, `TileBanksView`)                                                                                                                                                                                                          | All tile banks, coins on pass tiles, octagon action tokens                                                                                                    |
| `TopPanel/TopPanel*.cs`, `MainTopPanel.cs`                                                                                                               | [`ui/chrome/TopPanelBar.tsx`](src/ui/chrome/TopPanelBar.tsx)                                                                                                                                                                                                                                                                               | Step button, 2-line log/message display, history buttons, rules slider, keyboard shortcuts                                                                    |
| `TopPanel/HistoryOverlay.cs`, `HistoryMapView.cs`, `MainNotes.cs`, `MainConvert.cs`, `MainEndgame.cs`                                                    | [`ui/overlays/`](src/ui/overlays) (`BookmarkMapOverlay`, `LogOverlay`, `NotesDialog`, `ImportJsonDialog`, `BookmarkletDialog`, `EndgameScoreboardDialog`, `ModalDialog`) — all lazy-loaded via `React.lazy`                                                                                                                                | Native `<dialog>` modals + SVG bookmark tree (auto-closes on jump) + 3-tab endgame stats                                                                      |
| `Main/MainPoints.cs`, `MainPieces.cs`, `Parts/GatheringLight.cs`                                                                                         | [`ui/animations/`](src/ui/animations) (`GatheringLightLayer`, `gathering-light-builders`, `gathering-light-waapi`, `usePieceSlides`, `useSetupChoreography`) + [`ui/anim-anchors.ts`](src/ui/anim-anchors.ts)                                                                                                                              | Compositor WAAPI orbs, Geologists flying rocks, 220 ms FLIP piece/bridge slides & setup flights                                                               |

### Platform & Architectural Differences Worth Knowing

- **Top-Layer Modals (`<dialog>`):** Blocking overlays (`NotesDialog`, `EndgameScoreboardDialog`, `ImportJsonDialog`, `BookmarkletDialog`, `LandscapeChoiceDialog`) share [`ModalDialog.tsx`](src/ui/overlays/ModalDialog.tsx), using native `<dialog>` + `showModal()`, `closedby="any"` with a Safari pointer outside-rect fallback, and `overscroll-behavior: contain` — replacing Godot's `CanvasLayer` modal stack.
- **Progressive File System Access API + Safari Fallback:** On Chromium/Edge desktop, [`src/storage/file-io.ts`](src/storage/file-io.ts) uses `showOpenFilePicker` / `showSaveFilePicker` and remembers the active `FileSystemFileHandle` in `HistoryStore` so `Ctrl+S` saves in-place and `Ctrl+Shift+S` opens Save As (just like Godot's `_savePath`). Installed desktop PWAs also register `.tmcalc`/`.tmmap` via `file_handlers` + `window.launchQueue`. On Safari/Firefox/iOS, file operations fall back seamlessly to deferred-revoke downloads (`downloadTextFile()`) and `<input type="file">`, while **IndexedDB** (`navigator.storage.persist()`) persists autosaves 2 seconds after every move.
- **Animation Anchors (`data-anim-anchor`):** Instead of querying Godot scene node transforms, DOM/SVG targets publish canonical `data-anim-anchor` attributes via [`src/ui/anim-anchors.ts`](src/ui/anim-anchors.ts). `usePieceSlides` runs WAAPI FLIP piece/bridge slides, `useSetupChoreography` drives setup map/round/pass tile flights and board fade-ins, and `GatheringLightLayer` launches gold/resource orbs and ticks `inFlightResources` counts as orbs arrive.
- **Code Splitting (Vite 8 Rolldown):** `vite.config.ts` splits `react-vendor` and `core-engine` into long-term cacheable chunks and lazy-loads `@convert/*`, `MapSelectScreen`, and all overlays via `React.lazy` / dynamic `import()`, keeping the initial bundle fast on cellular iOS Safari.
- **iOS Safari Rubber-Band & Zoom Discipline:** `App.tsx` attaches a `{ passive: false }` `touchmove` scroll lock **strictly while a piece drag is active** (`isDragging === true`) so normal page scrolling on iPhone/iPad stays completely smooth while dragging pieces never bounces the viewport.
