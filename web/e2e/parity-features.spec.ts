import { expect, test, type Page } from '@playwright/test';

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

async function pickRoundAndPassTiles(page: Page, passTileCount = 5): Promise<void> {
  await expect(page.getByRole('heading', { name: /Choose Round Tiles/i })).toBeVisible();
  const roundTileGrid = page.locator('main > div').first().locator('div.grid button');
  for (let i = 0; i < 6; i++) {
    await roundTileGrid.nth(i).click();
  }
  await page.getByRole('button', { name: 'Confirm Round Tiles' }).click();

  await expect(page.getByRole('heading', { name: /Choose Pass Tiles/i })).toBeVisible();
  const setupPassTiles = page
    .locator('main > div')
    .first()
    .locator('button[aria-label^="Pass tile "]');
  for (let i = 0; i < passTileCount; i++) {
    await setupPassTiles.nth(i).click();
  }
  await page.getByRole('button', { name: /Confirm Pass Tiles/i }).click();
}

test('Custom Map Editor: paint, Undo/Redo via TopPanel, submit, and undo back to reopen', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await page.getByRole('button', { name: 'Start / Confirm' }).click();

  // Open Custom Map Editor
  await expect(page.getByRole('heading', { name: 'Choose a Map' })).toBeVisible();
  await page.getByRole('button', { name: /Custom Map/i }).click();
  await expect(page.getByRole('heading', { name: 'Custom Map Editor' })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // Select Swamp brush and paint hex 0 (Original hex 0 is Plains)
  await page
    .getByRole('group', { name: 'Terrain brush' })
    .getByRole('button', { name: 'Swamp' })
    .click();
  const hex0 = page.locator('[data-editor-hex="0"]');
  await expect(hex0).toBeVisible();
  const beforeLabel = await hex0.getAttribute('aria-label');
  await hex0.click();
  await expect(hex0).toHaveAttribute('aria-label', /Hex 1: Swamp/);

  // TopPanel Undo reverts the painted hex
  const topUndo = page.locator('header').getByRole('button', { name: 'Undo' });
  const topRedo = page.locator('header').getByRole('button', { name: 'Redo' });
  await expect(topUndo).toBeEnabled();
  await topUndo.click();
  await expect(hex0).toHaveAttribute('aria-label', beforeLabel ?? 'Hex 1: Plains');

  // TopPanel Redo restores the painted hex
  await expect(topRedo).toBeEnabled();
  await topRedo.click();
  await expect(hex0).toHaveAttribute('aria-label', /Hex 1: Swamp/);

  // Submit custom map -> advances to Choose Round Tiles
  const proceedBtn = page.getByRole('button', { name: 'Proceed', exact: true });
  await expect(proceedBtn).toBeEnabled();
  await proceedBtn.click();
  await expect(page.getByRole('heading', { name: /Choose Round Tiles/i })).toBeVisible();

  // Undo from Choose Round Tiles reopens Custom Map Editor with the edited map
  await topUndo.click();
  await expect(page.getByRole('heading', { name: 'Custom Map Editor' })).toBeVisible();
  await expect(hex0).toHaveAttribute('aria-label', /Hex 1: Swamp/);

  expect(errors).toEqual([]);
});

test('Special Landscapes (Official & Nafghar): picker modal, flip pill, and LandscapeTooltip', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await page.getByLabel('Landscapes').check();
  await page.getByLabel('Fan factions').check();
  await page.getByLabel(/Nafghar/i).check();
  await page.getByRole('button', { name: 'Start / Confirm' }).click();

  await page
    .getByRole('button', { name: /Base|Original/i })
    .first()
    .click();
  await pickRoundAndPassTiles(page, 5);

  // Pick Treasurers -> Nafghar landscape picker modal opens with Side A / Side B text
  await expect(page.getByRole('heading', { name: /Choose Factions/i })).toBeVisible();
  await page.getByRole('button', { name: /^Treasurers/i }).click();

  const pickerDialog = page.locator('dialog[open]');
  await expect(pickerDialog).toBeVisible();
  await expect(pickerDialog).toContainText(/Cost:/i);
  await expect(pickerDialog).toContainText(/Side A/i);
  await expect(pickerDialog).toContainText(/Side B/i);
  // Pick the two-sided idea (or first idea)
  await pickerDialog
    .getByRole('button', { name: /Side A/i })
    .first()
    .click();
  await expect(pickerDialog).toBeHidden();

  // Pick Witches (two-sided official landscape: Witches' Hollow)
  await page.getByRole('button', { name: /^Witches/i }).click();
  await page.getByRole('button', { name: 'Confirm Factions' }).click();

  // Start game (skip VP tweaks)
  await page.getByRole('button', { name: 'Confirm current step' }).click();

  // Place starting dwellings (Treasurers x2, Witches x2)
  await showBoardTabIfMobile(page);
  const legalHexes = page.locator('[data-drop-hex][aria-label*="(legal target)"]');
  for (let i = 0; i < 4; i++) {
    await expect(legalHexes.first()).toBeVisible();
    await legalHexes.first().click();
  }

  // Pick starting pass tiles
  const passBank = page.getByRole('group', { name: 'Pass tiles bank' });
  for (let i = 0; i < 2; i++) {
    const enabledPass = passBank
      .locator('button[aria-label^="Pass tile "]:not([disabled])')
      .first();
    await expect(enabledPass).toBeVisible();
    await enabledPass.click();
  }

  // Now in Round 1 Playing (Treasurers active with two-sided landscape well)
  await showPlayersTabIfMobile(page);
  const treasurersBoard = page.getByRole('article', { name: /Treasurers player board/i });
  await expect(treasurersBoard).toBeVisible();

  // Flip two-sided landscape well pill Side A -> Side B
  const flipBtn = treasurersBoard.getByRole('button', { name: /Side A/i });
  await expect(flipBtn).toBeVisible();
  await flipBtn.click();
  await expect(treasurersBoard.getByRole('button', { name: /Side B/i })).toBeVisible();

  // Open LandscapeTooltip via info ("i") button, dismiss via Escape, reopen and dismiss via close button
  const inspectBtn = treasurersBoard.getByRole('button', {
    name: /Inspect .* special landscape/i,
  });
  await expect(inspectBtn).toBeVisible();
  await inspectBtn.click();
  const tooltipDialog = page.locator('[role="dialog"]').filter({ hasText: /Effect:/i });
  await expect(tooltipDialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(tooltipDialog).toBeHidden();

  await inspectBtn.click();
  await expect(tooltipDialog).toBeVisible();
  await tooltipDialog.getByRole('button', { name: /Close .* details/i }).click();
  await expect(tooltipDialog).toBeHidden();

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('Fan Factions UI: Changelings B/C wheel, Geologists rocks, Djinni/Goblins/Firewalkers controls', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await page.getByLabel('Fire & Ice').check();
  await page.getByLabel('Fan factions').check();
  await page.getByRole('button', { name: 'Start / Confirm' }).click();

  await page
    .getByRole('button', { name: /Base|Original/i })
    .first()
    .click();
  // 4-player game -> 7 pass tiles
  await pickRoundAndPassTiles(page, 7);

  await expect(page.getByRole('heading', { name: /Choose Factions/i })).toBeVisible();

  // 1. Pick Changelings (Variable) -> starting terrain wheel opens (pick Lakes so Swamp/Desert remain free)
  await page.getByRole('button', { name: /^Changelings/i }).click();
  const startWheel = page.getByRole('dialog', { name: /Changelings: Choose Starting Terrain/i });
  await expect(startWheel).toBeVisible();
  await startWheel.getByRole('button', { name: /^Lake/i }).click();
  await expect(startWheel).toBeHidden();

  // 2. Pick Goblins, Djinni, and Firewalkers
  await page.getByRole('button', { name: /^Goblins/i }).click();
  await page.getByRole('button', { name: /^Djinni/i }).click();
  await page.getByRole('button', { name: /^Firewalkers/i }).click();

  await page.getByRole('button', { name: 'Confirm Factions' }).click();

  // ChoosingSpecialTerrain: Firewalkers (Volcano) chooses starting terrain first, then Changelings B/C wheel
  const fwWheel = page.getByRole('dialog', { name: /Firewalkers: Choose Starting Terrain/i });
  await expect(fwWheel).toBeVisible();
  await fwWheel.getByRole('button', { name: /^Mountain$/i }).click();
  await expect(fwWheel).toBeHidden();

  const bcWheel = page.getByRole('dialog', { name: /Changelings: Choose Terrain B/i });
  await expect(bcWheel).toBeVisible();
  await bcWheel.getByRole('button', { name: /^Forest$/i }).click();
  const cWheel = page.getByRole('dialog', { name: /Changelings: Choose Terrain C/i });
  await expect(cWheel).toBeVisible();
  await cWheel.getByRole('button', { name: /^Plains$/i }).click();
  await expect(cWheel).toBeHidden();

  // Start game
  await page.getByRole('button', { name: 'Confirm current step' }).click();

  // Place starting dwellings (4 players x 2 = 8 dwellings) + Djinni starting steps if prompted
  await showBoardTabIfMobile(page);
  const legalHexes = page.locator('[data-drop-hex][aria-label*="(legal target)"]');
  for (let step = 0; step < 12; step++) {
    const passBank = page.getByRole('group', { name: 'Pass tiles bank' });
    const enabledPass = passBank
      .locator('button[aria-label^="Pass tile "]:not([disabled])')
      .first();
    if (await enabledPass.isVisible().catch(() => false)) {
      break;
    }
    if (
      await legalHexes
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      await legalHexes.first().click();
    } else {
      // Djinni starting cult steps on cult board
      const fireTrack = page.getByRole('button', { name: /^Fire cult track/i });
      if (await fireTrack.isVisible().catch(() => false)) {
        await fireTrack.click();
      }
    }
  }

  // Pick starting pass tiles for all 4 players
  const passBank = page.getByRole('group', { name: 'Pass tiles bank' });
  for (let i = 0; i < 4; i++) {
    const enabledPass = passBank
      .locator('button[aria-label^="Pass tile "]:not([disabled])')
      .first();
    await expect(enabledPass).toBeVisible();
    await enabledPass.click();
  }

  // Verify Goblins Treasures, Djinni Lamps & Firewalkers Pyro by inspecting their panels
  await showPlayersTabIfMobile(page);

  const goblinsCompact = page.getByRole('article', { name: /Goblins compact panel/i });
  await expect(goblinsCompact).toBeVisible();
  await goblinsCompact.getByRole('button').first().click();
  const goblinsBoard = page.getByRole('article', { name: /Goblins player board/i });
  await expect(goblinsBoard).toContainText(/Treasures:/i);
  await goblinsBoard.getByRole('button', { name: 'Close', exact: true }).click();

  const djinniCompact = page.getByRole('article', { name: /Djinni compact panel/i });
  await djinniCompact.getByRole('button').first().click();
  const djinniBoard = page.getByRole('article', { name: /Djinni player board/i });
  await expect(djinniBoard).toContainText(/Lamps:/i);
  await djinniBoard.getByRole('button', { name: 'Close', exact: true }).click();

  const fwCompact = page.getByRole('article', { name: /Firewalkers compact panel/i });
  await fwCompact.getByRole('button').first().click();
  const fwBoard = page.getByRole('article', { name: /Firewalkers player board/i });
  await expect(fwBoard.locator('button[title*="Pyro level"]')).toBeVisible();

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('Geologists wheel & rocks and Kingdom of Ember setup', async ({ page }) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await page.getByLabel('Fire & Ice').check();
  await page.getByLabel('Fan factions').check();
  await page.getByLabel('Set up a game in progress').check();
  await page.getByRole('button', { name: 'Start / Confirm' }).click();

  await page
    .getByRole('button', { name: /Base|Original/i })
    .first()
    .click();
  await pickRoundAndPassTiles(page, 5);

  await expect(page.getByRole('heading', { name: /Choose Factions/i })).toBeVisible();
  await page.getByRole('button', { name: /^Geologists/i }).click();
  const geoWheel = page.getByRole('dialog', { name: /Geologists: Choose Starting Terrain/i });
  await expect(geoWheel).toBeVisible();
  await geoWheel.getByRole('button', { name: /^Swamp/i }).click();
  await expect(geoWheel).toBeHidden();

  await page.getByRole('button', { name: /^Kingdom of Ember/i }).click();
  await page.getByRole('button', { name: 'Confirm Factions' }).click();

  await showPlayersTabIfMobile(page);
  const geoBoard = page.getByRole('article', { name: /Geologists player board/i });
  await expect(geoBoard).toBeVisible();
  const rockBtn = geoBoard.getByRole('button', { name: /Open Geologists terrain wheel/i });
  await expect(rockBtn).toBeVisible();
  await rockBtn.click();
  const rockDialog = page.getByRole('dialog', { name: /rock|wheel|terrain/i });
  await expect(rockDialog).toBeVisible();
  await rockDialog.getByRole('button', { name: 'Close terrain wheel' }).click();
  await expect(rockDialog).toBeHidden();

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('Calculator Mode: +1 resource bar and Neutral Bank place/remove dwelling and priest', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await page.getByLabel('Calculator', { exact: true }).check();
  await page.getByRole('button', { name: 'Start / Confirm' }).click();

  await page
    .getByRole('button', { name: /Base|Original/i })
    .first()
    .click();
  await pickRoundAndPassTiles(page, 5);

  // Calculator mode has 1 player and proceeds directly to PlacingDwellings after Confirm Factions
  await expect(page.getByRole('heading', { name: /Choose Factions/i })).toBeVisible();
  await page.getByRole('button', { name: /^Nomads/i }).click();
  await page.getByRole('button', { name: 'Confirm Factions' }).click();

  // Place Nomads' 3 starting dwellings
  await showBoardTabIfMobile(page);
  const legalHexes = page.locator('[data-drop-hex][aria-label*="(legal target)"]');
  for (let i = 0; i < 3; i++) {
    await expect(legalHexes.first()).toBeVisible();
    await legalHexes.first().click();
  }

  // Pick initial pass tile
  const passBank = page.getByRole('group', { name: 'Pass tiles bank' });
  await passBank.locator('button[aria-label^="Pass tile "]:not([disabled])').first().click();

  // Verify Calculator +1 bar gains resources
  await showPlayersTabIfMobile(page);
  const calcBar = page.getByRole('toolbar', { name: /Calculator \+1 resources for Nomads/i });
  await expect(calcBar).toBeVisible();

  const nomadsBoard = page.getByRole('article', { name: /Nomads player board/i });
  const coinAnchor = nomadsBoard.locator('[data-anim-anchor*="coin"]').first();
  const coinsBefore = Number.parseInt((await coinAnchor.textContent()) ?? '0', 10);
  await calcBar.getByRole('button', { name: '+1 Coin for Nomads' }).click();
  await expect(coinAnchor).toContainText(new RegExp(`^${coinsBefore + 1}\\b`));

  // Verify Neutral Opponent Bank places & removes Neutral Dwelling and Neutral Priest
  const neutralBank = page.getByRole('region', { name: 'Neutral opponent bank' });
  await expect(neutralBank).toBeVisible();

  await neutralBank.getByRole('button', { name: /Neutral Dwelling/i }).click();
  await showBoardTabIfMobile(page);
  const legalNeutralHex = page.locator('[data-drop-hex][aria-label*="(legal target)"]').first();
  await expect(legalNeutralHex).toBeVisible();
  await legalNeutralHex.click();

  await showPlayersTabIfMobile(page);
  await expect(
    neutralBank.getByRole('button', { name: /Neutral Dwelling \(1 placed\)/i }),
  ).toBeVisible();

  // Place Neutral Priest
  await neutralBank.getByRole('button', { name: /Neutral Priest/i }).click();
  await showBoardTabIfMobile(page);
  const fireSlot = page.locator('[data-drop-priest-track="Fire"][data-drop-priest-slot="0"]');
  await expect(fireSlot).toBeVisible();
  await fireSlot.click();

  await showPlayersTabIfMobile(page);
  await expect(
    neutralBank.getByRole('button', { name: /Neutral Priest \(1 placed\)/i }),
  ).toBeVisible();

  // Clear all neutral pieces
  await neutralBank.getByRole('button', { name: /Clear all \(2\)/i }).click();
  await expect(
    neutralBank.getByRole('button', { name: /Neutral Dwelling \(0 placed\)/i }),
  ).toBeVisible();
  await expect(
    neutralBank.getByRole('button', { name: /Neutral Priest \(0 placed\)/i }),
  ).toBeVisible();

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('Edit Position Mode (SettingUp): touch ± controls, Treasurers Safe editor, cult steppers, issue cycling', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  await page.goto('/?fresh=1');
  await page.getByLabel('Fan factions').check();
  await page.getByLabel('Set up a game in progress').check();
  await page.getByRole('button', { name: 'Start / Confirm' }).click();

  await page
    .getByRole('button', { name: /Base|Original/i })
    .first()
    .click();
  await pickRoundAndPassTiles(page, 5);

  await page.getByRole('button', { name: /^Treasurers/i }).click();
  await page.getByRole('button', { name: /^Nomads/i }).click();
  await page.getByRole('button', { name: 'Confirm Factions' }).click();

  // Should now be in SettingUp with Treasurers open
  await showPlayersTabIfMobile(page);
  const treasurersBoard = page.getByRole('article', { name: /Treasurers player board/i });
  await expect(treasurersBoard).toBeVisible();

  const editControls = treasurersBoard.getByRole('region', { name: 'Edit position controls' });
  await expect(editControls).toBeVisible();

  // Adjust VP (+10) via touch-friendly Edit Position button
  const vpAnchor = treasurersBoard.locator('[data-anim-anchor*="vp"]').first();
  const vpBefore = Number.parseInt((await vpAnchor.textContent()) ?? '0', 10);
  await editControls.getByRole('button', { name: '+10', exact: true }).first().click();
  await expect(vpAnchor).toContainText(String(vpBefore + 10));

  // Open Treasurers Safe Editor in Setup and add +1 coin to safe
  await treasurersBoard.getByRole('button', { name: /Safe:/i }).click();
  await expect(treasurersBoard).toContainText('Edit Safe');
  const editSafeBox = treasurersBoard
    .locator('div')
    .filter({ hasText: /^Edit Safe/ })
    .first();
  await editSafeBox.getByRole('button', { name: '+1', exact: true }).first().click();
  await expect(treasurersBoard).toContainText(/1c · 0w · 0p/);

  // Adjust Cult Track via touch-friendly +1 stepper on Board
  await showBoardTabIfMobile(page);
  const incFire = page.getByRole('button', { name: 'Increase Fire track by 1' });
  await expect(incFire).toBeVisible();
  await incFire.click();

  // Click TopPanel step button to cycle setup issues
  const issueBtn = page.getByRole('button', { name: /Check setup issues/i });
  await expect(issueBtn).toBeVisible();
  await issueBtn.click();
  await expect(page.locator('header.tm-stone-frame')).toContainText(/\(1 of \d+\)/);

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('PWA manifest & icons return 200, reduced motion completes moves cleanly, and no overflow', async ({
  page,
  request,
}) => {
  const errors = attachErrorListeners(page);

  // Verify PWA manifest & icons return 200
  const pwaPaths = [
    '/manifest.webmanifest',
    '/icons/tm-icon-192.png',
    '/icons/tm-icon-512.png',
    '/icons/apple-touch-icon.png',
  ];
  for (const assetPath of pwaPaths) {
    const res = await request.get(assetPath);
    expect(res.status(), `Expected 200 for ${assetPath}`).toBe(200);
  }

  // Emulate prefers-reduced-motion: reduce and run through ChoosingGame -> ChoosingMap
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?fresh=1');
  await expectNoHorizontalOverflow(page);

  await page.getByRole('button', { name: 'Start / Confirm' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a Map' })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  expect(errors).toEqual([]);
});
