import { expect, test } from './test-fixtures';

test('switches authentication language without reloading or losing form state', async ({ page }) => {
  await page.goto('/sign-in');
  const form = page.locator('authn-sign-in-form');
  const email = form.getByLabel('Email');
  await email.fill('person@example.com');
  await form.getByLabel('Password').fill('language-test-password');
  await page.evaluate(() => { (window as Window & { languageTestMarker?: string }).languageTestMarker = 'preserved'; });

  await page.getByLabel('Language').selectOption('es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(form.getByLabel('Correo electrónico')).toHaveValue('person@example.com');
  await expect(form.getByRole('button', { name: 'Iniciar sesión' })).toBeVisible();
  await expect(form.getByLabel('Contraseña')).toBeVisible();
  await expect(form.getByLabel('Contraseña')).toHaveValue('language-test-password');
  expect(await page.evaluate(() => (window as Window & { languageTestMarker?: string }).languageTestMarker)).toBe('preserved');

  await page.getByLabel('Idioma').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(form.getByLabel('Email')).toHaveValue('person@example.com');
  await expect(form.getByLabel('Password')).toHaveValue('language-test-password');
});

test('sends the selected UI language with a recovery request to the Auth emulator', async ({ page }) => {
  test.skip(process.env['FIREBASE_EMULATORS'] !== 'true', 'Requires local Firebase emulators');
  await page.goto('/sign-in');
  await page.getByLabel('Language').selectOption('es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    const recovery = page.locator('authn-recovery-form');
    await recovery.getByLabel('Correo electrónico').fill('language-test@example.test');
        const request = page.waitForRequest((candidate) => {
          const url = new URL(candidate.url());
          return url.hostname === '127.0.0.1' && url.port === '9099' &&
            url.pathname.endsWith('/accounts:sendOobCode') && candidate.method() === 'POST';
        });
        await recovery.getByRole('button', { name: 'Enviar correo de recuperación' }).press('Enter');
    expect((await request).headers()['x-firebase-locale']).toBe('es');
});
