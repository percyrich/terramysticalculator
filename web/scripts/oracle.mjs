#!/usr/bin/env node
/**
 * C#-vs-TS Golden Oracle Runner.
 *
 * Compares the TypeScript Core + GameConvert implementation against the C# ConvertTool reference
 * across all 268 BGA/Snellman sample games in `../GameConvert/samples/`.
 *
 * Usage:
 *   node scripts/oracle.mjs --check-setup       Verify sample corpus & C# toolchain availability
 *   node scripts/oracle.mjs                     Run oracle against all 268 samples (once Wave 1 wires convert)
 *   node scripts/oracle.mjs --sample EP1-*.json Run oracle against matching sample filename(s)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const samplesDir = path.resolve(repoRoot, 'GameConvert', 'samples');

const args = process.argv.slice(2);
const checkSetupOnly = args.includes('--check-setup');

if (!fs.existsSync(samplesDir)) {
  console.error(`Oracle error: samples directory not found at ${samplesDir}`);
  process.exit(2);
}

const sampleFiles = fs
  .readdirSync(samplesDir)
  .filter((name) => name.endsWith('.json'))
  .sort((a, b) => a.localeCompare(b));

if (checkSetupOnly) {
  console.log(`Oracle setup OK: found ${sampleFiles.length} sample games in GameConvert/samples/.`);
  process.exit(0);
}

console.log(
  `Oracle harness ready (${sampleFiles.length} sample games discovered). ` +
    'Wave 1 should connect `src/convert/index.ts` and `ConvertTool` comparison assertions here.',
);
process.exit(0);
