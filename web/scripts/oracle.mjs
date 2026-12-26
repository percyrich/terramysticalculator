#!/usr/bin/env node
/**
 * C#-vs-TS Golden Oracle Runner.
 *
 * Compares the TypeScript Core + GameConvert implementation against the C# ConvertTool reference
 * across all 268 BGA/Snellman sample games in `../GameConvert/samples/`.
 *
 * Usage:
 *   node scripts/oracle.mjs --check-setup       Verify sample corpus & C# toolchain availability
 *   node scripts/oracle.mjs                     Run oracle against all 268 samples
 *   node scripts/oracle.mjs --sample EP1-*.json Run oracle against matching sample filename(s)
 *   node scripts/oracle.mjs --refresh-csharp    Re-run C# ConvertTool even if baseline is cached
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as viteBuild } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const samplesDir = path.resolve(repoRoot, 'GameConvert', 'samples');
const convertToolProj = path.resolve(repoRoot, 'ConvertTool', 'ConvertTool.csproj');
const convertToolDll = path.resolve(
  repoRoot,
  'ConvertTool',
  'bin',
  'Release',
  'net10.0',
  'ConvertTool.dll',
);
const cacheRoot = path.resolve(webRoot, '.oracle-cache');
const baselineDir = path.resolve(cacheRoot, 'csharp-baseline');
const sampleOutDir = path.resolve(cacheRoot, 'csharp-out');

function parseArgs(argv) {
  let checkSetupOnly = false;
  let refreshCsharp = false;
  const samplePatterns = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check-setup') {
      checkSetupOnly = true;
    } else if (arg === '--refresh-csharp') {
      refreshCsharp = true;
    } else if (arg === '--sample') {
      const next = argv[++i];
      if (!next) {
        console.error('Oracle error: --sample requires a glob or substring pattern.');
        process.exit(2);
      }
      for (const part of next.split(',')) {
        const trimmed = part.trim();
        if (trimmed) samplePatterns.push(trimmed);
      }
    } else if (arg.startsWith('--sample=')) {
      const val = arg.slice('--sample='.length);
      for (const part of val.split(',')) {
        const trimmed = part.trim();
        if (trimmed) samplePatterns.push(trimmed);
      }
    } else {
      console.error(`Oracle error: unknown argument "${arg}".`);
      process.exit(2);
    }
  }
  return { checkSetupOnly, refreshCsharp, samplePatterns };
}

function matchesPattern(filename, pattern) {
  const lowerName = filename.toLowerCase();
  const lowerPattern = pattern.toLowerCase();
  if (!lowerPattern.includes('*') && !lowerPattern.includes('?')) {
    return lowerName.includes(lowerPattern);
  }
  const escaped = lowerPattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const regexStr = '^' + escaped.replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
  return new RegExp(regexStr).test(lowerName);
}

async function loadTsBundle() {
  fs.mkdirSync(cacheRoot, { recursive: true });
  const entryPath = path.resolve(cacheRoot, 'oracle-entry.ts');
  const entrySource = [
    "export { GameConversion } from '@convert/index';",
    "export { SaveGame, History, INITIAL_GAME_STATE, factionName } from '@core/index';",
    '',
  ].join('\n');
  if (!fs.existsSync(entryPath) || fs.readFileSync(entryPath, 'utf8') !== entrySource) {
    fs.writeFileSync(entryPath, entrySource, 'utf8');
  }

  await viteBuild({
    configFile: false,
    root: webRoot,
    logLevel: 'error',
    resolve: {
      alias: {
        '@core': path.resolve(webRoot, 'src/core'),
        '@convert': path.resolve(webRoot, 'src/convert'),
        '@art': path.resolve(webRoot, 'src/art'),
        '@store': path.resolve(webRoot, 'src/store'),
        '@storage': path.resolve(webRoot, 'src/storage'),
        '@ui': path.resolve(webRoot, 'src/ui'),
      },
    },
    build: {
      outDir: cacheRoot,
      emptyOutDir: false,
      minify: false,
      sourcemap: false,
      lib: {
        entry: entryPath,
        formats: ['es'],
        fileName: () => 'oracle-bundle.mjs',
      },
    },
  });

  const bundlePath = path.resolve(cacheRoot, 'oracle-bundle.mjs');
  return import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);
}

function runDotnet(args, label) {
  const res = spawnSync('dotnet', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) {
    throw new Error(`Failed to invoke dotnet (${label}): ${res.error.message}`);
  }
  return res;
}

function ensureConvertToolBuilt() {
  if (fs.existsSync(convertToolDll)) {
    const dllMtime = fs.statSync(convertToolDll).mtimeMs;
    const dirsToCheck = [
      path.resolve(repoRoot, 'ConvertTool'),
      path.resolve(repoRoot, 'GameConvert'),
      path.resolve(repoRoot, 'Core'),
    ];
    let stale = false;
    for (const dir of dirsToCheck) {
      if (newestSourceMtime(dir) > dllMtime) {
        stale = true;
        break;
      }
    }
    if (!stale) return;
  }
  const buildRes = runDotnet(
    ['build', convertToolProj, '-c', 'Release', '--nologo', '-v', 'q'],
    'build ConvertTool',
  );
  if (buildRes.status !== 0) {
    throw new Error(
      `dotnet build ConvertTool failed (exit ${buildRes.status}):\n${buildRes.stdout}\n${buildRes.stderr}`,
    );
  }
}

function newestSourceMtime(dir) {
  let newest = 0;
  if (!fs.existsSync(dir)) return newest;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'bin' ||
      entry.name === 'obj' ||
      entry.name === 'out' ||
      entry.name === 'samples'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = newestSourceMtime(full);
      if (sub > newest) newest = sub;
    } else if (entry.name.endsWith('.cs') || entry.name.endsWith('.csproj')) {
      const m = fs.statSync(full).mtimeMs;
      if (m > newest) newest = m;
    }
  }
  return newest;
}

function ensureCsharpBaseline(allSampleFiles, selectedFiles, refreshCsharp) {
  const isFullRun = selectedFiles.length === allSampleFiles.length;
  const summaryPath = path.join(baselineDir, 'summary.txt');

  if (!refreshCsharp && fs.existsSync(summaryPath)) {
    const summaryText = fs.readFileSync(summaryPath, 'utf8');
    const summaryLines = summaryText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    // summary.txt has one line per game + 1 footer line ("X of Y games converted to the end.")
    if (summaryLines.length === allSampleFiles.length + 1) {
      return { dir: baselineDir, summaryMap: null };
    }
  }

  ensureConvertToolBuilt();

  if (isFullRun || refreshCsharp) {
    fs.rmSync(baselineDir, { recursive: true, force: true });
    fs.mkdirSync(baselineDir, { recursive: true });
    const start = Date.now();
    const res = runDotnet([convertToolDll, samplesDir, '', baselineDir], 'ConvertTool folder');
    if (res.status !== 0 && res.status !== 3) {
      throw new Error(
        `C# ConvertTool failed on samples folder (exit ${res.status}):\n${res.stdout}\n${res.stderr}`,
      );
    }
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(
      `C# ConvertTool baseline generated (${allSampleFiles.length} samples in ${elapsed}s).`,
    );
    return { dir: baselineDir, summaryMap: null };
  }

  // Subset run without an existing full baseline: convert only the requested samples into sampleOutDir.
  fs.mkdirSync(sampleOutDir, { recursive: true });
  for (const file of selectedFiles) {
    const fullPath = path.join(samplesDir, file);
    const res = runDotnet([convertToolDll, fullPath, '', sampleOutDir], `ConvertTool ${file}`);
    if (res.status !== 0 && res.status !== 3) {
      throw new Error(
        `C# ConvertTool failed on ${file} (exit ${res.status}):\n${res.stdout}\n${res.stderr}`,
      );
    }
  }
  return { dir: sampleOutDir, summaryMap: null };
}

function parseReport(reportText) {
  const lines = reportText.split(/\r?\n/);
  const summaryIdx = lines.findIndex((l) => l.trim() === '== Summary');
  const summaryLines = [];
  if (summaryIdx >= 0) {
    for (let i = summaryIdx + 1; i < lines.length; i++) {
      const l = lines[i].trim();
      if (l === '' || l.startsWith('== ')) break;
      summaryLines.push(l);
    }
  }
  const headerLine = summaryLines[0] ?? '';
  const statusLine = summaryLines[1] ?? '';
  const countsLine = summaryLines[2] ?? '';

  const movesMatch = /, (\d+) Core moves\.$/.exec(headerLine);
  const coreMoves = movesMatch ? Number.parseInt(movesMatch[1], 10) : null;

  const completed =
    statusLine.startsWith('Converted to the end of the game.') ||
    statusLine.startsWith('Game in progress:');
  const stoppedLine = statusLine.startsWith('Stopped:') ? statusLine : null;

  const finalIdx = lines.findIndex((l) => l.trim() === '== Final scoring');
  const finalScores = [];
  if (finalIdx >= 0) {
    for (let i = finalIdx + 1; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      if (l.startsWith('  ')) continue;
      if (l.startsWith("Core's game did not reach the end.")) break;
      const m = /^(.+?) \((.*)\): Core (\d+|\?), (?:BGA|Snellman) (\d+|\?)$/.exec(l);
      if (m) {
        finalScores.push({
          factionName: m[1],
          player: m[2],
          core: m[3] === '?' ? null : Number.parseInt(m[3], 10),
          site: m[4] === '?' ? null : Number.parseInt(m[4], 10),
        });
      }
    }
  }

  return { coreMoves, completed, statusLine, stoppedLine, countsLine, finalScores };
}

// Normalize a `Stopped: ...` line so C# record ToString vs TS formatMove differences
// (and British/American move type spelling like TakeFavour vs TakeFavor) don't trigger false diffs,
// while still strictly comparing the stop place, refused move type, and exact refusal reason.
function normalizeStopLine(line) {
  if (!line) return '';
  let s = line.trim();
  // Normalize "Stopped: <place>: Core REFUSED <MoveType> { ... }: <reason>"
  const refused = /^Stopped: ([^:]+): Core REFUSED (\w+)\s*\{[^}]*\}: (.*)$/.exec(s);
  if (refused) {
    const place = refused[1].trim();
    const moveType = refused[2].replace(/Favour/g, 'Favor');
    const reason = refused[3].trim();
    return `Stopped: ${place}: Core REFUSED ${moveType}: ${reason}`;
  }
  return s;
}

function snapshotState(state) {
  return {
    phase: state.phase,
    round: state.round,
    activePlayer: state.activePlayer,
    players: state.players.map((p) => ({
      faction: p.faction,
      vp: p.victoryPoints,
      coins: p.coins,
      workers: p.workers,
      priests: p.priests.length,
      power: [p.power.bowl1, p.power.bowl2, p.power.bowl3],
      tracks: [...p.trackSteps],
      shipping: p.shipping,
      spadeUpgrades: p.spadeUpgrades,
      keys: p.keys,
      favors: p.favorTiles.map((t) => t.id),
      passTile: p.passTile,
      extraPassTile: p.extraPassTile,
    })),
    finalScores: state.finalScores.map((fs) => ({
      faction: fs.faction,
      before: fs.victoryPointsBefore,
      coins: fs.coins,
      coinPoints: fs.coinPoints,
      trackSteps: [...fs.trackSteps],
      trackPoints: [...fs.trackPoints],
      network: fs.network,
      networkPoints: fs.networkPoints,
      tile: fs.tile,
      tileValue: fs.tileValue,
      tilePoints: fs.tilePoints,
      total: fs.total,
    })),
  };
}

function diffSnapshots(labelA, a, labelB, b) {
  const diffs = [];
  if (a.phase !== b.phase) diffs.push(`phase: ${labelA}=${a.phase}, ${labelB}=${b.phase}`);
  if (a.round !== b.round) diffs.push(`round: ${labelA}=${a.round}, ${labelB}=${b.round}`);
  if (a.activePlayer !== b.activePlayer) {
    diffs.push(`activePlayer: ${labelA}=${a.activePlayer}, ${labelB}=${b.activePlayer}`);
  }
  if (a.players.length !== b.players.length) {
    diffs.push(`playerCount: ${labelA}=${a.players.length}, ${labelB}=${b.players.length}`);
  } else {
    for (let i = 0; i < a.players.length; i++) {
      const pa = a.players[i];
      const pb = b.players[i];
      if (JSON.stringify(pa) !== JSON.stringify(pb)) {
        diffs.push(
          `player[${pa.faction}]: ${labelA}=${JSON.stringify(pa)} vs ${labelB}=${JSON.stringify(pb)}`,
        );
      }
    }
  }
  if (JSON.stringify(a.finalScores) !== JSON.stringify(b.finalScores)) {
    diffs.push(
      `finalScores: ${labelA}=${JSON.stringify(a.finalScores)} vs ${labelB}=${JSON.stringify(b.finalScores)}`,
    );
  }
  return diffs;
}

async function main() {
  const { checkSetupOnly, refreshCsharp, samplePatterns } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(samplesDir)) {
    console.error(`Oracle error: samples directory not found at ${samplesDir}`);
    process.exit(2);
  }

  const allSampleFiles = fs
    .readdirSync(samplesDir)
    .filter((name) => name.endsWith('.json'))
    .sort((a, b) => a.localeCompare(b));

  if (checkSetupOnly) {
    const dotnetCheck = runDotnet(['--version'], 'dotnet --version');
    if (dotnetCheck.status !== 0) {
      console.error('Oracle setup FAILED: dotnet SDK not available on PATH.');
      process.exit(2);
    }
    console.log(
      `Oracle setup OK: found ${allSampleFiles.length} sample games in GameConvert/samples/, dotnet ${dotnetCheck.stdout.trim()}.`,
    );
    process.exit(0);
  }

  const selectedFiles =
    samplePatterns.length === 0
      ? allSampleFiles
      : allSampleFiles.filter((file) => samplePatterns.some((pat) => matchesPattern(file, pat)));

  if (selectedFiles.length === 0) {
    console.error(`Oracle error: no sample files matched pattern(s): ${samplePatterns.join(', ')}`);
    process.exit(2);
  }

  const startTime = Date.now();
  const [{ GameConversion, SaveGame }, csharp] = await Promise.all([
    loadTsBundle(),
    Promise.resolve().then(() =>
      ensureCsharpBaseline(allSampleFiles, selectedFiles, refreshCsharp),
    ),
  ]);

  let completedBga = 0;
  let totalBga = 0;
  let completedSnellman = 0;
  let totalSnellman = 0;
  let matched = 0;
  const failures = [];

  for (const file of selectedFiles) {
    const fullPath = path.join(samplesDir, file);
    const rawJson = fs.readFileSync(fullPath, 'utf8');
    const gameDiffs = [];

    const { result, error } = GameConversion.convert(rawJson);
    if (error !== null || result === null) {
      failures.push({ file, diffs: [`TS GameConversion failed: ${error ?? 'null result'}`] });
      continue;
    }

    if (result.site === 'BGA') {
      totalBga++;
      if (result.completed) completedBga++;
    } else if (result.site === 'Snellman') {
      totalSnellman++;
      if (result.completed) completedSnellman++;
    }

    const stem = result.fileStem;
    const csReportPath = path.join(csharp.dir, `${stem}-report.txt`);
    const csTmcalcPath = path.join(csharp.dir, `${stem}.tmcalc`);

    if (!fs.existsSync(csReportPath) || !fs.existsSync(csTmcalcPath)) {
      failures.push({
        file,
        diffs: [
          `C# baseline files missing for stem "${stem}" in ${csharp.dir} (run with --refresh-csharp)`,
        ],
      });
      continue;
    }

    const csReport = parseReport(fs.readFileSync(csReportPath, 'utf8'));
    const tsReport = parseReport(result.report);

    // 1. Completion status
    if (result.completed !== csReport.completed) {
      gameDiffs.push(
        `completed mismatch: TS=${result.completed} (${tsReport.statusLine}), C#=${csReport.completed} (${csReport.statusLine})`,
      );
    }

    // 2. For stopped games, identical stop reason / move / packet / row
    if (!result.completed && !csReport.completed) {
      const tsNorm = normalizeStopLine(tsReport.stoppedLine);
      const csNorm = normalizeStopLine(csReport.stoppedLine);
      if (tsNorm !== csNorm) {
        gameDiffs.push(`stop mismatch:\n      TS: ${tsNorm}\n      C#: ${csNorm}`);
      }
    }

    // 2b. Core move count parity
    if (tsReport.coreMoves !== csReport.coreMoves) {
      gameDiffs.push(`coreMoves mismatch: TS=${tsReport.coreMoves}, C#=${csReport.coreMoves}`);
    }

    // 3. Final VP scores (and faction scores) matching C# report
    if (JSON.stringify(tsReport.finalScores) !== JSON.stringify(csReport.finalScores)) {
      gameDiffs.push(
        `report finalScores mismatch:\n      TS: ${JSON.stringify(tsReport.finalScores)}\n      C#: ${JSON.stringify(csReport.finalScores)}`,
      );
    }

    const tsSnap = snapshotState(result.history.current);

    // 4. TS .tmcalc save/reload round-trip
    const tsTmcalcJson = SaveGame.toJson(result.history);
    const tsReloaded = SaveGame.fromJson(tsTmcalcJson);
    if (tsReloaded.error !== null) {
      gameDiffs.push(`TS .tmcalc round-trip error: ${tsReloaded.error}`);
    } else if (tsReloaded.problem !== null) {
      gameDiffs.push(
        `TS .tmcalc round-trip refused move at pos ${tsReloaded.problem.position}: ${tsReloaded.problem.reason}`,
      );
    } else if (tsReloaded.history === null) {
      gameDiffs.push('TS .tmcalc round-trip returned null history');
    } else {
      const rtDiffs = diffSnapshots(
        'TS',
        tsSnap,
        'TS-reload',
        snapshotState(tsReloaded.history.current),
      );
      for (const d of rtDiffs) gameDiffs.push(`TS round-trip state diff: ${d}`);
    }

    // 5. Cross-compatibility: load C#'s generated .tmcalc save in TS SaveGame.fromJson
    const csTmcalcJson = fs.readFileSync(csTmcalcPath, 'utf8');
    const csLoaded = SaveGame.fromJson(csTmcalcJson);
    if (csLoaded.error !== null) {
      gameDiffs.push(`C# .tmcalc load error in TS: ${csLoaded.error}`);
    } else if (csLoaded.problem !== null) {
      gameDiffs.push(
        `C# .tmcalc load refused move in TS at pos ${csLoaded.problem.position}: ${csLoaded.problem.reason}`,
      );
    } else if (csLoaded.history === null) {
      gameDiffs.push('C# .tmcalc load returned null history');
    } else {
      const crossDiffs = diffSnapshots(
        'TS',
        tsSnap,
        'C#-tmcalc',
        snapshotState(csLoaded.history.current),
      );
      for (const d of crossDiffs) gameDiffs.push(`C#-vs-TS state diff: ${d}`);
    }

    if (gameDiffs.length === 0) {
      matched++;
    } else {
      failures.push({ file, stem, diffs: gameDiffs });
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(
    `\nOracle summary (${selectedFiles.length} samples in ${elapsed}s): ` +
      `${matched}/${selectedFiles.length} matched C# identically.`,
  );
  if (totalBga > 0) {
    console.log(`  BGA:      ${completedBga}/${totalBga} completed`);
  }
  if (totalSnellman > 0) {
    console.log(`  Snellman: ${completedSnellman}/${totalSnellman} completed`);
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} sample(s) had mismatches:`);
    for (const f of failures) {
      console.error(`\n  FAIL ${f.file}${f.stem ? ` (${f.stem})` : ''}:`);
      for (const d of f.diffs) {
        console.error(`    - ${d}`);
      }
    }
    process.exit(1);
  }

  console.log(
    'ALL checks passed (completion, stop reasons, final VP, .tmcalc round-trips, C# cross-loads).',
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('Oracle fatal error:', err);
  process.exit(2);
});
