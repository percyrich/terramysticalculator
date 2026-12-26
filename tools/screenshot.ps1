<#
.SYNOPSIS
    Captures a PNG screenshot from the Godot TMCalc app and exits cleanly.

.EXAMPLE
    .\tools\screenshot.ps1 -Out screenshots\start.png
    .\tools\screenshot.ps1 -Out screenshots\midgame.png -Load ConvertTool\out\game.tmcalc -Bookmark "Round 3"
    .\tools\screenshot.ps1 -Out screenshots\log.png -Load ConvertTool\out\game.tmcalc -Overlay log
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Out,

    [string]$Load,
    [string]$Bookmark,
    [int]$Undo = 0,

    [ValidateSet("", "map", "log")]
    [string]$Overlay = "",

    [int]$WaitFrames = 6,
    [string]$GodotPath = $env:GODOT_PATH
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($GodotPath)) {
    $GodotPath = "C:\Tools\Godot_v4.7.1-stable_mono_win64\Godot_v4.7.1-stable_mono_win64_console.exe"
}

if (-not (Test-Path $GodotPath)) {
    throw "Godot executable not found at '$GodotPath'. Set GODOT_PATH or pass -GodotPath."
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ProjectDir = Join-Path $RepoRoot "tm-calc"
$AbsOut = if ([System.IO.Path]::IsPathRooted($Out)) {
    [System.IO.Path]::GetFullPath($Out)
} else {
    [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Out))
}

$UserArgs = @("--screenshot=$AbsOut", "--wait-frames=$WaitFrames")

if (-not [string]::IsNullOrWhiteSpace($Load)) {
    $AbsLoad = if ([System.IO.Path]::IsPathRooted($Load)) {
        [System.IO.Path]::GetFullPath($Load)
    } else {
        [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $Load))
    }
    $UserArgs += "--load=$AbsLoad"
}

if (-not [string]::IsNullOrWhiteSpace($Bookmark)) {
    $UserArgs += "--bookmark=$Bookmark"
}

if ($Undo -gt 0) {
    $UserArgs += "--undo=$Undo"
}

if (-not [string]::IsNullOrWhiteSpace($Overlay)) {
    $UserArgs += "--overlay=$Overlay"
}

$GodotArgs = @("--path", $ProjectDir, "--windowed", "--") + $UserArgs

& $GodotPath @GodotArgs
$exitCode = $LASTEXITCODE
if ($exitCode -ne 0) {
    throw "Godot exited with code $exitCode"
}
if (-not (Test-Path $AbsOut)) {
    throw "Screenshot was not created at $AbsOut"
}
Write-Host "Saved screenshot to $AbsOut"
