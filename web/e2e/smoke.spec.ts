import { expect, test } from '@playwright/test';

test('renders scaffold shell and lazy-loaded shared SVG art cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Terra Mysticalculator' })).toBeVisible();

  const portrait = page.getByRole('img', { name: 'Auren faction portrait' });
  await expect(portrait).toBeVisible();
  const portraitLoaded = await portrait.evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
  );
  expect(portraitLoaded).toBe(true);

  const landscape = page.getByRole('img', { name: 'Auren Tree of Serenity landscape' });
  await expect(landscape).toBeVisible();
  const landscapeLoaded = await landscape.evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
  );
  expect(landscapeLoaded).toBe(true);

  expect(errors).toEqual([]);
});
