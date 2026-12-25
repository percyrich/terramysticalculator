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
