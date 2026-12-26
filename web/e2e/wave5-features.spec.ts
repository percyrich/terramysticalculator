import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BGA_SAMPLE_JSON = path.resolve(__dirname, '../../GameConvert/samples/CC1-186687932.json');

function attachErrorListeners(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return errors;
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function showPlayersTabIfMobile(page: Page): Promise<void> {
  const playersTab = page.getByRole('button', { name: /^Players \(/i });
  if (await playersTab.isVisible()) {
    await playersTab.click();
  }
}

async function showBoardTabIfMobile(page: Page): Promise<void> {
  const boardTab = page.getByRole('button', { name: 'Board & Map' });
  if (await boardTab.isVisible()) {
    await boardTab.click();
  }
}

async function importSampleBgaGame(page: Page): Promise<Locator> {
  await page.goto('/?fresh=1');
  await expect(page.getByRole('button', { name: 'Select Terra Mystica' })).toBeVisible();

  await page.getByRole('button', { name: 'Bookmark Map' }).click();
  const bookmarkMap = page.getByRole('region', { name: 'Bookmark Map' });
  await expect(bookmarkMap).toBeVisible();

  await bookmarkMap.getByRole('button', { name: 'Load JSON' }).click();
  const importDialog = page.locator('dialog[open]');
  await expect(importDialog).toBeVisible();

  const sampleJson = fs.readFileSync(BGA_SAMPLE_JSON, 'utf8');
  await importDialog.getByLabel('Paste JSON').fill(sampleJson);
  await importDialog.getByRole('button', { name: 'Import & Load' }).click();

  const continueBtn = importDialog.getByRole('button', { name: 'Continue to Board' });
  if (await continueBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await continueBtn.click();
  }

  const endgameDialog = page.locator('dialog[open]');
  await expect(endgameDialog).toBeVisible();
  await expect(endgameDialog.getByRole('heading', { name: 'Endgame Scoreboard' })).toBeVisible();
  return endgameDialog;
}

async function readScoreboardFactionTotals(endgameDialog: Locator): Promise<string[]> {
  const headerCells = endgameDialog.locator('table thead th[scope="col"]');
  const count = await headerCells.count();
  const summaries: string[] = [];
  // Skip first column ("Category")
  for (let i = 1; i < count; i++) {
    const text = ((await headerCells.nth(i).textContent()) ?? '').replace(/\s+/g, ' ').trim();
    summaries.push(text);
  }
  return summaries;
}

async function expectNonZeroBox(locator: Locator, minWidth = 50, minHeight = 20): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(minWidth);
  expect(box!.height).toBeGreaterThan(minHeight);
}

test('Shareable #g=... game link generates compact URL and restores identical game state', async ({
  page,
  context,
}) => {
  const errors = attachErrorListeners(page);

  const endgameDialog = await importSampleBgaGame(page);
  const originalTotals = await readScoreboardFactionTotals(endgameDialog);
  expect(originalTotals.length).toBeGreaterThanOrEqual(2);

  await endgameDialog.getByRole('button', { name: /Close/i }).click();
  await expect(endgameDialog).toBeHidden();

  await showBoardTabIfMobile(page);
  const shareBtn = page.getByRole('button', { name: 'Share game link' });
  await expect(shareBtn).toBeEnabled();
  await shareBtn.click();

  const shareDialog = page.locator('dialog[open]');
  await expect(shareDialog).toBeVisible();
  await expect(shareDialog.getByRole('heading', { name: 'Share Game' })).toBeVisible();

  const urlInput = shareDialog.getByLabel('Shareable game URL');
  await expect(urlInput).toHaveValue(/#g=v1\./);
  const shareUrl = await urlInput.inputValue();
  const hashIndex = shareUrl.indexOf('#g=v1.');
  expect(hashIndex).toBeGreaterThanOrEqual(0);
  const shareHash = shareUrl.slice(hashIndex);

  // Verify compact indicator and < 4,000 chars
  expect(shareUrl.length).toBeLessThan(4000);
  await expect(shareDialog.getByText('Compact', { exact: true })).toBeVisible();
  await expect(shareDialog.getByText(/chars · \d+ moves? · active line/i)).toBeVisible();

  await shareDialog.getByRole('button', { name: /Close/i }).click();
  await expect(shareDialog).toBeHidden();

  // Open a fresh page with /?fresh=1<hash> and verify exact restoration
  const freshPage = await context.newPage();
  const freshErrors = attachErrorListeners(freshPage);
  try {
    await freshPage.goto(`/?fresh=1${shareHash}`);

    const restoredEndgame = freshPage.locator('dialog[open]');
    await expect(restoredEndgame).toBeVisible();
    await expect(
      restoredEndgame.getByRole('heading', { name: 'Endgame Scoreboard' }),
    ).toBeVisible();

    const restoredTotals = await readScoreboardFactionTotals(restoredEndgame);
    expect(restoredTotals).toEqual(originalTotals);

    await restoredEndgame.getByRole('button', { name: /Close/i }).click();
    await expect(restoredEndgame).toBeHidden();

    // SharedGameBanner (role="status") is visible and dismisses cleanly
    const sharedBanner = freshPage.getByRole('status').filter({
      hasText: /Shared game loaded from link/i,
    });
    await expect(sharedBanner).toBeVisible();
    await sharedBanner.getByRole('button', { name: 'Dismiss' }).click();
    await expect(sharedBanner).toBeHidden();

    await expectNoHorizontalOverflow(freshPage);
    expect(freshErrors).toEqual([]);
  } finally {
    await freshPage.close();
  }

  expect(errors).toEqual([]);
});

test('Interactive SVG Analysis Charts work in Endgame and Mid-Game with round jumping', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  const endgameDialog = await importSampleBgaGame(page);

  // Switch to Charts tab inside EndgameScoreboardDialog
  const tablist = endgameDialog.getByRole('tablist', { name: 'Scoreboard categories' });
  await tablist.getByRole('tab', { name: 'Charts' }).click();
  await expect(tablist.getByRole('tab', { name: 'Charts' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Verify all 3 SVG charts render with non-zero bounding boxes
  const vpTrajectorySvg = endgameDialog.locator('svg[aria-label^="VP Trajectory line chart"]');
  const vpBreakdownSvg = endgameDialog.locator('svg[aria-label^="VP Sources stacked bar chart"]');
  const sparklineSvgs = endgameDialog.locator('svg[aria-label*="per round:"]');

  await expectNonZeroBox(vpTrajectorySvg, 120, 60);
  await expectNonZeroBox(vpBreakdownSvg, 120, 40);
  expect(await sparklineSvgs.count()).toBeGreaterThanOrEqual(2);
  await expectNonZeroBox(sparklineSvgs.first(), 80, 20);

  // Toggle Raw VP vs Projected Total VP
  const rawBtn = endgameDialog.getByRole('button', { name: 'Raw VP', exact: true });
  const projectedBtn = endgameDialog.getByRole('button', {
    name: 'Projected Total VP',
    exact: true,
  });
  await expect(projectedBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(rawBtn).toHaveAttribute('aria-pressed', 'false');

  await rawBtn.click();
  await expect(rawBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(projectedBtn).toHaveAttribute('aria-pressed', 'false');

  await projectedBtn.click();
  await expect(projectedBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(rawBtn).toHaveAttribute('aria-pressed', 'false');

  await expectNoHorizontalOverflow(page);

  // Click R3 round marker pill to jump directly to Round 3
  const jumpGroup = endgameDialog.locator('[aria-label="Jump to round"]');
  await jumpGroup.getByRole('button', { name: 'R3', exact: true }).click();

  // Overlay closes and board jumps to Round 3
  await expect(endgameDialog).toBeHidden();
  await showBoardTabIfMobile(page);
  await expect(page.locator('header.tm-stone-frame')).toContainText(/Jumped to R3/i);

  // Open mid-game Analysis Charts via TopPanelBar button
  const chartsBtn = page.getByRole('button', { name: 'Analysis Charts' });
  await expect(chartsBtn).toBeVisible();
  await chartsBtn.click();

  const chartsDialog = page.locator('dialog[open]');
  await expect(chartsDialog).toBeVisible();
  await expect(chartsDialog.getByRole('heading', { name: 'Game Analysis Charts' })).toBeVisible();

  await expectNonZeroBox(
    chartsDialog.locator('svg[aria-label^="VP Trajectory line chart"]'),
    120,
    60,
  );
  await expectNonZeroBox(
    chartsDialog.locator('svg[aria-label^="VP Sources stacked bar chart"]'),
    120,
    40,
  );
  await expectNonZeroBox(chartsDialog.locator('svg[aria-label*="per round:"]').first(), 80, 20);

  // Jump from mid-game charts to R5
  const midJumpGroup = chartsDialog.locator('[aria-label="Jump to round"]');
  await midJumpGroup.getByRole('button', { name: 'R5', exact: true }).click();
  await expect(chartsDialog).toBeHidden();
  await expect(page.locator('header.tm-stone-frame')).toContainText(/Jumped to R5/i);

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('Tabletop controls (SFX + Wake Lock) and reduced-motion UX work cleanly', async ({ page }) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await expect(page.getByRole('button', { name: 'Select Terra Mystica' })).toBeVisible();

  // 1. Tabletop SFX toggle starts muted, persists tmcalc:sfx-enabled in localStorage, and toggles back
  const sfxBtn = page.getByRole('button', { name: 'Toggle tabletop sound effects' });
  await expect(sfxBtn).toBeVisible();
  await expect(sfxBtn).toHaveAttribute('aria-pressed', 'false');

  await sfxBtn.click();
  await expect(sfxBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.localStorage.getItem('tmcalc:sfx-enabled'))).toBe('true');

  await sfxBtn.click();
  await expect(sfxBtn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.localStorage.getItem('tmcalc:sfx-enabled'))).toBe(
    'false',
  );

  // 2. Screen Wake Lock button toggles cleanly when supported or is cleanly hidden when unsupported
  const hasWakeLockApi = await page.evaluate(
    () =>
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof navigator.wakeLock?.request === 'function',
  );
  const wakeLockBtn = page.getByRole('button', { name: 'Keep screen awake' });
  if (hasWakeLockApi) {
    await expect(wakeLockBtn).toBeVisible();
    await expect(wakeLockBtn).toHaveAttribute('aria-pressed', 'false');
    await wakeLockBtn.click();
    await expect(wakeLockBtn).toHaveAttribute('aria-pressed', 'true');
    await wakeLockBtn.click();
    await expect(wakeLockBtn).toHaveAttribute('aria-pressed', 'false');
  } else {
    await expect(wakeLockBtn).toHaveCount(0);
  }

  // 3. Reduced motion: setup transition (ChoosingGame -> ChoosingMap), panel inspect/collapse, and board move
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.getByRole('button', { name: 'Start / Confirm' }).click();
  const mapHeading = page.getByRole('heading', { name: 'Choose a Map' });
  await expect(mapHeading).toBeVisible();
  await expect
    .poll(async () => mapHeading.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)))
    .toBe(1);

  // Load sample game, jump to R3 via Charts, inspect/collapse an opponent panel, and trigger a board move
  const endgameDialog = await importSampleBgaGame(page);
  const tablist = endgameDialog.getByRole('tablist', { name: 'Scoreboard categories' });
  await tablist.getByRole('tab', { name: 'Charts' }).click();
  await endgameDialog
    .locator('[aria-label="Jump to round"]')
    .getByRole('button', { name: 'R3', exact: true })
    .click();
  await expect(endgameDialog).toBeHidden();

  // Inspect & collapse an opponent compact panel
  await showPlayersTabIfMobile(page);
  const compactPanel = page.locator('article[aria-label$="compact panel"]').first();
  await expect(compactPanel).toBeVisible();
  await compactPanel.click();

  // Verify inspected panel renders at opacity 1
  const openBoard = page.locator('article[aria-label$="player board"]').first();
  await expect(openBoard).toBeVisible();
  await expect
    .poll(async () => openBoard.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)))
    .toBe(1);

  // Collapse inspected panel (via Escape)
  await page.keyboard.press('Escape');
  await expect(compactPanel).toBeVisible();

  // Trigger a board move (Redo replays the next game move from R3 start)
  await showBoardTabIfMobile(page);
  const redoBtn = page.locator('header.tm-stone-frame').getByRole('button', { name: 'Redo' });
  await expect(redoBtn).toBeEnabled();
  await redoBtn.click();

  // Verify map and panels remain visible at opacity 1 with zero console errors
  const mapSection = page.locator('section[aria-label="Game map"]');
  await expect(mapSection).toBeVisible();
  await expect
    .poll(async () => mapSection.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)))
    .toBe(1);

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
