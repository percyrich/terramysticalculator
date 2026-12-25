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

async function advanceToChoosingRoundTiles(page: Page, setupInProgress = false): Promise<void> {
  await page.goto('/?fresh=1');
  if (setupInProgress) {
    await page.getByLabel('Set up a game in progress').check();
  }
  await page.getByRole('button', { name: 'Start / Confirm' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a Map' })).toBeVisible();
  await page
    .getByRole('button', { name: /Base|Original/i })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: /Choose Round Tiles/i })).toBeVisible();
}

async function pickRoundAndPassTiles(page: Page, passTileCount = 5): Promise<void> {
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

async function advanceToPlacingDwellings(page: Page): Promise<void> {
  await advanceToChoosingRoundTiles(page);
  await pickRoundAndPassTiles(page, 5);
  await expect(page.getByRole('heading', { name: /Choose Factions/i })).toBeVisible();
  await page.getByRole('button', { name: /^Nomads/i }).click();
  await page.getByRole('button', { name: /^Witches/i }).click();
  await page.getByRole('button', { name: 'Confirm Factions' }).click();
  await page.getByRole('button', { name: 'Confirm current step' }).click();
}

test('Portrait orientation gives hex map full width with wrapped round tiles below; landscape stays side-by-side', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  await advanceToChoosingRoundTiles(page);
  // Pick all 6 round tiles so RoundTilesColumn has full content to measure
  const roundTileGrid = page.locator('main > div').first().locator('div.grid button');
  for (let i = 0; i < 6; i++) {
    await roundTileGrid.nth(i).click();
  }

  const boardLayout = page.locator('.tm-board-layout');
  const mapSection = page.locator('section[aria-label="Game map"]');
  const roundAside = page.locator('aside[aria-label="Round tiles"]');

  // 1. Portrait iPad (834x1194)
  await page.setViewportSize({ width: 834, height: 1194 });
  await expect(mapSection).toBeVisible();
  await expect(roundAside).toBeVisible();

  const ipadContainerBox = await boardLayout.boundingBox();
  const ipadMapBox = await mapSection.boundingBox();
  const ipadRoundBox = await roundAside.boundingBox();
  expect(ipadContainerBox).not.toBeNull();
  expect(ipadMapBox).not.toBeNull();
  expect(ipadRoundBox).not.toBeNull();

  expect(ipadMapBox!.width).toBeGreaterThanOrEqual(ipadContainerBox!.width * 0.9);
  expect(ipadRoundBox!.y).toBeGreaterThanOrEqual(ipadMapBox!.y + ipadMapBox!.height - 4);
  expect(ipadRoundBox!.width).toBeGreaterThan(ipadRoundBox!.height);
  await expectNoHorizontalOverflow(page);

  // 2. Portrait phone (390x844)
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mapSection).toBeVisible();
  await expect(roundAside).toBeVisible();

  const phoneContainerBox = await boardLayout.boundingBox();
  const phoneMapBox = await mapSection.boundingBox();
  const phoneRoundBox = await roundAside.boundingBox();
  expect(phoneContainerBox).not.toBeNull();
  expect(phoneMapBox).not.toBeNull();
  expect(phoneRoundBox).not.toBeNull();

  expect(phoneMapBox!.width).toBeGreaterThanOrEqual(phoneContainerBox!.width * 0.9);
  expect(phoneRoundBox!.y).toBeGreaterThanOrEqual(phoneMapBox!.y + phoneMapBox!.height - 4);
  expect(phoneRoundBox!.width).toBeGreaterThan(phoneRoundBox!.height);
  await expectNoHorizontalOverflow(page);

  // 3. Landscape (1194x834) keeps Round tiles side-by-side to the right of the map
  await page.setViewportSize({ width: 1194, height: 834 });
  await expect(mapSection).toBeVisible();
  await expect(roundAside).toBeVisible();

  const landMapBox = await mapSection.boundingBox();
  const landRoundBox = await roundAside.boundingBox();
  expect(landMapBox).not.toBeNull();
  expect(landRoundBox).not.toBeNull();

  expect(landRoundBox!.x).toBeGreaterThanOrEqual(landMapBox!.x + landMapBox!.width - 4);
  expect(landRoundBox!.y).toBeLessThan(landMapBox!.y + landMapBox!.height);
  await expectNoHorizontalOverflow(page);

  expect(errors).toEqual([]);
});

test('Real pointer-drag places a dwelling from the player bank onto a legal hex', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  // Ensure both player panel and map are visible simultaneously (including on iPhone project)
  const vp = page.viewportSize();
  if (!vp || vp.width < 1000) {
    await page.setViewportSize({ width: 1194, height: 834 });
  }

  await advanceToPlacingDwellings(page);

  const nomadsBoard = page.getByRole('article', { name: /Nomads player board/i });
  await expect(nomadsBoard).toBeVisible();

  const dwellingHandle = nomadsBoard
    .locator('button.tm-drag-handle[aria-label^="Nomads Dwelling"]')
    .first();
  await expect(dwellingHandle).toBeVisible();

  const targetHex = page.locator('[data-drop-hex][aria-label*="(legal target)"]').first();
  await expect(targetHex).toBeVisible();
  const targetHexIndex = await targetHex.getAttribute('data-drop-hex');
  expect(targetHexIndex).not.toBeNull();

  await dwellingHandle.scrollIntoViewIfNeeded();
  await targetHex.scrollIntoViewIfNeeded();

  const srcBox = await dwellingHandle.boundingBox();
  const dstBox = await targetHex.boundingBox();
  expect(srcBox).not.toBeNull();
  expect(dstBox).not.toBeNull();

  const srcX = srcBox!.x + srcBox!.width / 2;
  const srcY = srcBox!.y + srcBox!.height / 2;
  const dstX = dstBox!.x + dstBox!.width / 2;
  const dstY = dstBox!.y + dstBox!.height / 2;

  // Perform real pointer drag across > 10px threshold
  await page.mouse.move(srcX, srcY);
  await page.mouse.down();
  await page.mouse.move(srcX + 24, srcY + 12, { steps: 5 });

  // Verify InteractionStore drag path activated (isDragging: true sets html.tm-dragging-active)
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.classList.contains('tm-dragging-active')),
    )
    .toBe(true);

  await page.mouse.move(dstX, dstY, { steps: 10 });
  await page.mouse.up();

  // Verify drag ended cleanly and Nomads Dwelling was placed on the exact target hex
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.classList.contains('tm-dragging-active')),
    )
    .toBe(false);

  const placedHex = page.locator(`[data-drop-hex="${targetHexIndex}"]`);
  await expect(placedHex).toHaveAttribute('aria-label', /Nomads Dwelling/);

  expect(errors).toEqual([]);
});

test('Setup tile-flight & screen-fade complete cleanly (default and reduced motion)', async ({
  page,
}) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const errors = attachErrorListeners(page);
    await page.emulateMedia({ reducedMotion });

    await advanceToChoosingRoundTiles(page);

    // Choose 6 round tiles, Undo 1, re-pick 1, confirm
    const roundTileGrid = page.locator('main > div').first().locator('div.grid button');
    for (let i = 0; i < 6; i++) {
      await roundTileGrid.nth(i).click();
    }
    const topUndo = page.locator('header').getByRole('button', { name: 'Undo' });
    await topUndo.click();
    await roundTileGrid.nth(5).click();
    await page.getByRole('button', { name: 'Confirm Round Tiles' }).click();

    // Choose 5 pass tiles, Undo 1, re-pick 1, confirm
    await expect(page.getByRole('heading', { name: /Choose Pass Tiles/i })).toBeVisible();
    const setupPassTiles = page
      .locator('main > div')
      .first()
      .locator('button[aria-label^="Pass tile "]');
    for (let i = 0; i < 5; i++) {
      await setupPassTiles.nth(i).click();
    }
    await topUndo.click();
    await setupPassTiles.nth(4).click();
    await page.getByRole('button', { name: /Confirm Pass Tiles/i }).click();

    // Choose 2 factions and confirm
    await expect(page.getByRole('heading', { name: /Choose Factions/i })).toBeVisible();
    await page.getByRole('button', { name: /^Nomads/i }).click();
    await page.getByRole('button', { name: /^Witches/i }).click();
    await page.getByRole('button', { name: 'Confirm Factions' }).click();

    // Verify player boards appear at full opacity: 1 and no orphaned fixed flight ghosts remain
    await showPlayersTabIfMobile(page);
    const nomadsPanel = page.getByRole('article', { name: /Nomads compact panel/i });
    await expect(nomadsPanel).toBeVisible();

    await expect
      .poll(async () =>
        nomadsPanel.evaluate((el) => Number.parseFloat(getComputedStyle(el).opacity)),
      )
      .toBe(1);

    await expect
      .poll(() =>
        page.evaluate(() => {
          const ghosts = Array.from(document.body.children).filter(
            (el) =>
              el instanceof HTMLElement &&
              el.getAttribute('aria-hidden') === 'true' &&
              getComputedStyle(el).position === 'fixed',
          );
          return ghosts.length;
        }),
      )
      .toBe(0);

    expect(errors).toEqual([]);
  }
});

test('Bookmark Map auto-closes when jumping to an earlier bookmark', async ({ page }) => {
  const errors = attachErrorListeners(page);

  await advanceToChoosingRoundTiles(page);
  const roundTileGrid = page.locator('main > div').first().locator('div.grid button');

  // Pick 2 round tiles, then create a bookmark
  await roundTileGrid.nth(0).click();
  await roundTileGrid.nth(1).click();
  await expect(page.getByRole('heading', { name: 'Choose Round Tiles (2 / 6)' })).toBeVisible();

  await page.keyboard.press('b');

  // Pick 2 more round tiles
  await roundTileGrid.nth(2).click();
  await roundTileGrid.nth(3).click();
  await expect(page.getByRole('heading', { name: 'Choose Round Tiles (4 / 6)' })).toBeVisible();

  // Open Bookmark Map (M) and jump to the earlier bookmark
  await page.keyboard.press('m');
  const bookmarkMap = page.getByRole('region', { name: 'Bookmark Map' });
  await expect(bookmarkMap).toBeVisible();

  // Click the manual bookmark (it is the second bookmark after "Session start")
  const bookmarkButtons = bookmarkMap.locator('button[aria-label^="Rename "]');
  expect(await bookmarkButtons.count()).toBeGreaterThanOrEqual(2);
  const renameLabel = await bookmarkButtons.nth(1).getAttribute('aria-label');
  const bookmarkName = (renameLabel ?? '').replace(/^Rename /, '');
  expect(bookmarkName.length).toBeGreaterThan(0);

  await bookmarkMap.getByRole('button', { name: bookmarkName, exact: true }).click();

  // Bookmark Map must auto-close and state must jump back to 2 round tiles
  await expect(bookmarkMap).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Choose Round Tiles (2 / 6)' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('Desktop SettingUp right-click & Shift-click, compact panel enrichment, and graphical PassTileCard', async ({
  page,
}) => {
  const errors = attachErrorListeners(page);

  // Part A: SettingUp desktop click / Shift+click / right-click / Shift+right-click
  await advanceToChoosingRoundTiles(page, true);
  await pickRoundAndPassTiles(page, 5);
  await page.getByRole('button', { name: /^Nomads/i }).click();
  await page.getByRole('button', { name: /^Witches/i }).click();
  await page.getByRole('button', { name: 'Confirm Factions' }).click();

  await showPlayersTabIfMobile(page);
  const nomadsSetupBoard = page.getByRole('article', { name: /Nomads player board/i });
  await expect(nomadsSetupBoard).toBeVisible();

  const coinBtn = nomadsSetupBoard.locator('button[data-anim-anchor*="coin"]').first();
  await expect(coinBtn).toBeVisible();
  const initialCoins = Number.parseInt((await coinBtn.textContent()) ?? '0', 10);

  await coinBtn.click();
  await expect(coinBtn).toContainText(new RegExp(`^${initialCoins + 1}\\b`));

  await coinBtn.click({ modifiers: ['Shift'] });
  await expect(coinBtn).toContainText(new RegExp(`^${initialCoins + 11}\\b`));

  await coinBtn.click({ button: 'right' });
  await expect(coinBtn).toContainText(new RegExp(`^${initialCoins + 10}\\b`));

  await coinBtn.click({ button: 'right', modifiers: ['Shift'] });
  await expect(coinBtn).toContainText(new RegExp(`^${initialCoins}\\b`));

  // Part B: Playing phase — compact panel enrichment & graphical PassTileCard
  await advanceToPlacingDwellings(page);
  await showBoardTabIfMobile(page);
  const legalHexes = page.locator('[data-drop-hex][aria-label*="(legal target)"]');
  for (let i = 0; i < 5; i++) {
    await expect(legalHexes.first()).toBeVisible();
    await legalHexes.first().click();
  }

  const passBank = page.getByRole('group', { name: 'Pass tiles bank' });
  for (let i = 0; i < 2; i++) {
    const enabledPass = passBank
      .locator('button[aria-label^="Pass tile "]:not([disabled])')
      .first();
    await expect(enabledPass).toBeVisible();
    await enabledPass.click();
  }

  await showPlayersTabIfMobile(page);

  // Active player (Nomads) open board renders graphical PassTileCard
  const nomadsBoard = page.getByRole('article', { name: /Nomads player board/i });
  await expect(nomadsBoard).toBeVisible();
  const ownedPassCard = nomadsBoard.locator(
    '[data-anim-anchor^="pass-tile:"][aria-label^="Pass tile "]',
  );
  await expect(ownedPassCard).toHaveCount(1);
  await expect(ownedPassCard).toBeVisible();

  // Opponent (Witches) compact panel shows mini power bowls, building counts, and pass badge
  const witchesCompact = page.getByRole('article', { name: /Witches compact panel/i });
  await expect(witchesCompact).toBeVisible();
  await expect(witchesCompact.locator('[title^="Power bowls I:"]')).toBeVisible();
  await expect(witchesCompact.locator('[title^="Buildings remaining"]')).toContainText(
    /D\d+\s+TP\d+\s+Te\d+\s+SH\d+\s+SA\d+/,
  );
  await expect(witchesCompact).toContainText(/P\d+/);

  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});
