import { test, expect } from './test-fixtures';

test('offers the supported languages in the global language selector', async ({ page }) => {
  await page.goto('/');

  const language = page.getByLabel('Language');
  await expect(language).toBeVisible();
  await expect(language.locator('option')).toHaveText(['English', 'Español']);
  await expect(language.locator('option').nth(0)).toHaveAttribute('value', 'en');
  await expect(language.locator('option').nth(1)).toHaveAttribute('value', 'es');
});
