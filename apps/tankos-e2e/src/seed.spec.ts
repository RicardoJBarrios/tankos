import { test, expect } from './test-fixtures';

test('loads the home page successfully', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.ok()).toBe(true);
  await expect(
    page.getByRole('heading', { level: 1, name: /Welcome tankos/ }),
  ).toBeVisible();
});
