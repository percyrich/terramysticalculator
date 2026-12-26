import { expect, test } from '@playwright/test';

test('renders ChoosingGame start screen and TopPanelBar without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('/?fresh=1');

  await expect(page.getByRole('button', { name: 'Select Terra Mystica' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Game options' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start / Confirm' })).toBeEnabled();

  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Redo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bookmark Map' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import game or save' })).toBeVisible();

  const rulesGroup = page.getByRole('group', { name: 'Rules strictness' });
  await expect(rulesGroup).toBeVisible();
  await expect(rulesGroup.getByRole('button', { name: 'Lenient' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  expect(errors).toEqual([]);
});
