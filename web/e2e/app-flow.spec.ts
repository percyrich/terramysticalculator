import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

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

test('full setup flow, Round 1 action, and Undo/Redo', async ({ page }) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');

  // 1. ChoosingGame
  await expect(page.getByRole('button', { name: 'Select Terra Mystica' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Game options' })).toBeVisible();
  await page.getByRole('button', { name: 'Start / Confirm' }).click();

  // 2. ChoosingMap
  await expect(page.getByRole('heading', { name: 'Choose a Map' })).toBeVisible();
  await page
    .getByRole('button', { name: /Base|Original/i })
    .first()
    .click();

  // 3. ChoosingRoundTiles — pick 6 round tiles and confirm
  await expect(page.getByRole('heading', { name: /Choose Round Tiles/i })).toBeVisible();
  const roundTileGrid = page.locator('main > div').first().locator('div.grid button');
  for (let i = 0; i < 6; i++) {
    await roundTileGrid.nth(i).click();
  }
  const confirmRoundBtn = page.getByRole('button', { name: 'Confirm Round Tiles' });
  await expect(confirmRoundBtn).toBeEnabled();
  await confirmRoundBtn.click();

  // 4. ChoosingPassTiles — pick 5 pass tiles (2-player game) and confirm
  await expect(page.getByRole('heading', { name: /Choose Pass Tiles/i })).toBeVisible();
  const setupPassTiles = page
    .locator('main > div')
    .first()
    .locator('button[aria-label^="Pass tile "]');
  for (let i = 0; i < 5; i++) {
    await setupPassTiles.nth(i).click();
  }
  const confirmPassBtn = page.getByRole('button', { name: /Confirm Pass Tiles \(2 Factions\)/i });
  await expect(confirmPassBtn).toBeEnabled();
  await confirmPassBtn.click();

  // 5. ChoosingFactions — verify lazy portrait loads, pick Nomads & Witches, confirm
  await expect(page.getByRole('heading', { name: /Choose Factions/i })).toBeVisible();
  const nomadsBtn = page.getByRole('button', { name: /^Nomads/i });
  await expect(nomadsBtn).toBeVisible();

  const nomadsPortrait = nomadsBtn.locator('img');
  await expect(nomadsPortrait).toBeVisible();
  await expect
    .poll(async () =>
      nomadsPortrait.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
    )
    .toBe(true);

  await nomadsBtn.click();
  await page.getByRole('button', { name: /^Witches/i }).click();
  const confirmFactionsBtn = page.getByRole('button', { name: 'Confirm Factions' });
  await expect(confirmFactionsBtn).toBeEnabled();
  await confirmFactionsBtn.click();

  // 6. SettingStartingVictoryPoints — adjust Nomads VP (+1) and start game
  const playersTab = page.getByRole('button', { name: /^Players \(/i });
  const boardTab = page.getByRole('button', { name: 'Board & Map' });
  if (await playersTab.isVisible()) {
    await playersTab.click();
  }

  const nomadsPanel = page.getByRole('article', { name: /Nomads compact panel/i });
  await expect(nomadsPanel).toBeVisible();
  await nomadsPanel.getByRole('button', { name: '+1', exact: true }).click();
  await expect(nomadsPanel).toContainText('21');

  if (await boardTab.isVisible()) {
    await boardTab.click();
  }
  await page.getByRole('button', { name: 'Confirm current step' }).click();

  // 7. PlacingDwellings — place all starting dwellings (Nomads x3, Witches x2)
  const legalHexes = page.locator('[data-drop-hex][aria-label*="(legal target)"]');
  for (let i = 0; i < 5; i++) {
    await expect(legalHexes.first()).toBeVisible();
    await legalHexes.first().click();
  }

  // 8. PickingPassTiles — both players pick starting pass tiles
  const passBank = page.getByRole('group', { name: 'Pass tiles bank' });
  await expect(passBank).toBeVisible();
  for (let i = 0; i < 2; i++) {
    const enabledPass = passBank
      .locator('button[aria-label^="Pass tile "]:not([disabled])')
      .first();
    await expect(enabledPass).toBeVisible();
    await enabledPass.click();
  }

  // 9. Playing (Round 1) — upgrade a Nomads Dwelling to a Trading Post
  const nomadsDwellingHex = page.locator('[data-drop-hex][aria-label*="Nomads Dwelling"]').first();
  await expect(nomadsDwellingHex).toBeVisible();
  await nomadsDwellingHex.click();

  const upgradeDialog = page.getByRole('dialog', { name: 'Upgrade building' });
  await expect(upgradeDialog).toBeVisible();
  await upgradeDialog.getByRole('button', { name: /Trading\s*Post/i }).click();

  const nomadsTpHex = page.locator('[data-drop-hex][aria-label*="Nomads TradingPost"]');
  await expect(nomadsTpHex).toHaveCount(1);

  // 10. Verify Undo (Ctrl+Z) and Redo (Ctrl+Y)
  await page.keyboard.press('Control+z');
  await expect(nomadsTpHex).toHaveCount(0);

  await page.keyboard.press('Control+y');
  await expect(nomadsTpHex).toHaveCount(1);

  expect(errors).toEqual([]);
});

test('imports BGA JSON game, navigates bookmarks, overlays, notes, and endgame scoreboard', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await expect(page.getByRole('button', { name: 'Select Terra Mystica' })).toBeVisible();

  // Open Bookmark Map
  await page.getByRole('button', { name: 'Bookmark Map' }).click();
  const bookmarkMap = page.getByRole('region', { name: 'Bookmark Map' });
  await expect(bookmarkMap).toBeVisible();

  // Open Import JSON dialog from Bookmark Map
  await bookmarkMap.getByRole('button', { name: 'Load JSON' }).click();
  const importDialog = page.locator('dialog[open]');
  await expect(importDialog).toBeVisible();

  // Paste BGA sample JSON directly into ImportJsonDialog and click Import & Load
  const sampleJson = fs.readFileSync(BGA_SAMPLE_JSON, 'utf8');
  await importDialog.getByLabel('Paste JSON').fill(sampleJson);
  await importDialog.getByRole('button', { name: 'Import & Load' }).click();

  // If conversion reported score differences, click Continue to Board
  const continueBtn = importDialog.getByRole('button', { name: 'Continue to Board' });
  if (await continueBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await continueBtn.click();
  }

  // Finished game auto-opens Endgame Scoreboard <dialog>
  const endgameDialog = page.locator('dialog[open]');
  await expect(endgameDialog).toBeVisible();
  await expect(endgameDialog.getByRole('heading', { name: 'Endgame Scoreboard' })).toBeVisible();

  const tablist = endgameDialog.getByRole('tablist', { name: 'Scoreboard categories' });
  await expect(tablist.getByRole('tab', { name: 'VPs' })).toHaveAttribute('aria-selected', 'true');

  const table = endgameDialog.locator('table');
  await expect(table).toBeVisible();
  await expect(table.locator('caption')).toContainText('breakdown by faction');
  expect(await table.locator('th[scope="col"]').count()).toBeGreaterThan(2);
  expect(await table.locator('th[scope="row"]').count()).toBeGreaterThan(3);

  await tablist.getByRole('tab', { name: 'Actions' }).click();
  await expect(tablist.getByRole('tab', { name: 'Actions' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await tablist.getByRole('tab', { name: 'Resources' }).click();
  await expect(tablist.getByRole('tab', { name: 'Resources' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Close Endgame Scoreboard
  await endgameDialog.getByRole('button', { name: /Close/i }).click();
  await expect(endgameDialog).toBeHidden();

  // Jump to R3_start via Bookmark Map (M) — jumping auto-closes the Bookmark Map
  await page.keyboard.press('m');
  await expect(bookmarkMap).toBeVisible();
  await bookmarkMap.getByRole('button', { name: 'R3_start', exact: true }).click();
  await expect(bookmarkMap).toBeHidden();

  // Verify mid-game board has map pieces
  const boardTab = page.getByRole('button', { name: 'Board & Map' });
  if (await boardTab.isVisible()) {
    await boardTab.click();
  }
  const mapPieces = page.locator(
    '[data-drop-hex][aria-label*="Dwelling"], [data-drop-hex][aria-label*="TradingPost"], [data-drop-hex][aria-label*="Stronghold"], [data-drop-hex][aria-label*="Temple"]',
  );
  expect(await mapPieces.count()).toBeGreaterThan(5);

  // Open Game Log (L), verify entries, toggle bookmark, close
  await page.keyboard.press('l');
  const gameLog = page.getByRole('region', { name: 'Game Log' });
  await expect(gameLog).toBeVisible();
  await expect(gameLog.getByRole('heading', { name: /Game Log \(\d+ entries\)/i })).toBeVisible();

  const firstBookmarkBtn = gameLog
    .getByRole('button', { name: /Add bookmark|Remove bookmark/i })
    .first();
  await expect(firstBookmarkBtn).toBeVisible();
  await firstBookmarkBtn.click();
  await gameLog.getByRole('button', { name: /Close/i }).click();
  await expect(gameLog).toBeHidden();

  // Open Notes dialog from Bookmark Map (M)
  await page.keyboard.press('m');
  await expect(bookmarkMap).toBeVisible();
  await bookmarkMap.getByRole('button', { name: 'Open Notes' }).click();

  const notesDialog = page.locator('dialog[open]');
  await expect(notesDialog).toBeVisible();
  await expect(notesDialog.getByRole('heading', { name: 'Game Notes' })).toBeVisible();
  await expect(notesDialog.getByRole('button', { name: 'Copy Notes' })).toBeVisible();
  await notesDialog.getByRole('button', { name: /Close/i }).click();
  await expect(notesDialog).toBeHidden();

  expect(errors).toEqual([]);
});
