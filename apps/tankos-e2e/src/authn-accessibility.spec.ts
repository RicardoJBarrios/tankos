import { randomUUID } from 'node:crypto';
import { expect, test } from './test-fixtures';
import {
  accountsEndpoint,
  deleteAccount,
  withEmulatorAccount,
} from './auth-emulator-accounts';

test.describe('authentication keyboard accessibility', () => {
  test.skip(process.env['FIREBASE_EMULATORS'] !== 'true', 'Requires local Firebase emulators');

  test('allows clipboard paste and provides password-manager autocomplete hints', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Clipboard permissions are tested in Chromium');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/sign-in');
    const form = page.locator('authn-sign-in-form');
    const email = form.getByLabel('Email');
    const password = form.getByLabel('Password');
    await expect(email).toHaveAttribute('autocomplete', 'username');
    await expect(password).toHaveAttribute('autocomplete', 'current-password');

    await page.evaluate(() => navigator.clipboard.writeText('person@example.com'));
    await email.focus();
    await page.keyboard.press('ControlOrMeta+V');
    await expect(email).toHaveValue('person@example.com');
    await page.evaluate(() => navigator.clipboard.writeText('example-password'));
    await password.focus();
    await page.keyboard.press('ControlOrMeta+V');
    await expect(password).toHaveValue('example-password');
    await expect(form.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  test('associates translated validation errors with sign-in and recovery fields', async ({ page }) => {
    await page.goto('/sign-in');
    const signIn = page.locator('authn-sign-in-form');
    const recovery = page.locator('authn-recovery-form');
    const email = signIn.locator('input[type=email]');
    const password = signIn.locator('input[type=password]');
    const recoveryEmail = recovery.locator('input[type=email]');

    for (const input of [email, password, recoveryEmail]) {
      await input.focus();
      await input.blur();
      await expect(input).toHaveAttribute('aria-invalid', 'true');
    }
    await expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    await expect(password).toHaveAccessibleDescription('Enter your password.');
    await expect(recoveryEmail).toHaveAccessibleDescription('Enter a valid email address.');
    await expect(email).toHaveAccessibleName('Email');
    await expect(password).toHaveAccessibleName('Password');
    await expect(recoveryEmail).toHaveAccessibleName('Email');
    const ids = await Promise.all([email, password, recoveryEmail].map((input) => input.getAttribute('aria-describedby')));
    expect(new Set(ids).size).toBe(3);
    expect(ids.every(Boolean)).toBe(true);

    await page.getByLabel('Language').selectOption('es');
    await expect(email).toHaveAccessibleDescription('Introduce un correo electrónico válido.');
    await expect(recoveryEmail).toHaveAccessibleDescription('Introduce un correo electrónico válido.');
    await expect(email).toHaveAccessibleName('Correo electrónico');
    await email.fill('person@example.com');
    await password.fill('test-password');
    await recoveryEmail.fill('person@example.com');
    for (const input of [email, password, recoveryEmail]) {
      await expect(input).not.toHaveAttribute('aria-describedby');
      await expect(input).not.toHaveAttribute('aria-invalid');
    }
  });

  test('signs in and navigates account controls using the keyboard', async ({ page, request, browserName }) => {
    const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    const email = `keyboard-${randomUUID()}@example.test`;
    const password = 'test-password-123';
    await withEmulatorAccount(request, email, password, async () => {
      await page.goto('/sign-in');
      const signIn = page.locator('authn-sign-in-form');
      const emailField = signIn.getByRole('textbox', { name: 'Email' });
      const passwordField = signIn.getByLabel('Password');
      const submit = signIn.getByRole('button', { name: 'Sign in' });
      await emailField.focus();
      await expect(emailField).toBeFocused();
      await page.keyboard.type(email);
      await page.keyboard.press(tab);
      await expect(passwordField).toBeFocused();
      await page.keyboard.type(password);
      await expect(submit).toBeEnabled();
      await page.keyboard.press(tab);
      await expect(submit).toBeFocused();
      const signedIn = page.waitForResponse((result) =>
        result.url().includes('accounts:signInWithPassword'),
      );
      await page.keyboard.press('Enter');
      expect((await signedIn).ok()).toBeTruthy();
      const continueToAccount = page.getByRole('link', { name: 'Continue to account' });
      await continueToAccount.focus();
      await expect(continueToAccount).toBeFocused();
      await page.keyboard.press('Enter');
      const account = page.locator('authn-account-management');
      await expect(account.getByText(`Signed in as ${email}.`)).toBeVisible();
      const fields = account.locator('form input');
      const fieldCases = [
        { name: 'Current password', description: 'Enter your password.', value: 'test-password' },
        { name: 'New password', description: 'Enter a new password.', value: 'test-password' },
        { name: 'Current password', description: 'Enter your password.', value: 'test-password' },
        { name: 'New email', description: 'Enter a valid email address.', value: 'person@example.com' },
      ];
      for (const [index, fieldCase] of fieldCases.entries()) {
        const field = fields.nth(index);
        await field.focus();
        await field.blur();
        await expect(field).toHaveAttribute('aria-invalid', 'true');
        await expect(field).toHaveAccessibleName(fieldCase.name);
        await expect(field).toHaveAccessibleDescription(fieldCase.description);
      }
      const errorIds = await fields.evaluateAll((elements) => elements.map((element) => element.getAttribute('aria-describedby')));
      expect(errorIds.every(Boolean)).toBe(true);
      expect(new Set(errorIds).size).toBe(4);
      for (const [index, fieldCase] of fieldCases.entries()) {
        await fields.nth(index).fill(fieldCase.value);
        await expect(fields.nth(index)).not.toHaveAttribute('aria-describedby');
      }
      const verification = account.getByRole('button', { name: 'Send verification email' });
      const signOut = account.getByRole('button', { name: 'Sign out' });
      await verification.focus();
      await page.keyboard.press(tab);
      await expect(signOut).toBeFocused();
      await page.keyboard.press(tab);
      await expect(account.getByLabel('Current password').first()).toBeFocused();
      await page.keyboard.press(tab);
      await expect(account.getByLabel('New password')).toBeFocused();
      await page.keyboard.press(tab);
      await expect(account.getByRole('button', { name: 'Update password' })).toBeFocused();
      await page.keyboard.press(tab);
      await expect(account.getByLabel('Current password').nth(1)).toBeFocused();
      await page.keyboard.press(tab);
      await expect(account.getByLabel('New email')).toBeFocused();
      await page.keyboard.press(tab);
      await expect(account.getByRole('button', { name: 'Request email change' })).toBeFocused();
      await page.keyboard.press(tab);
      const openDelete = account.getByRole('button', { name: 'Delete account…' });
      await expect(openDelete).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(account.getByLabel('Current password').nth(2)).toBeFocused();
      const deletionPassword = account.locator('form input').last();
      await deletionPassword.blur();
      await expect(deletionPassword).toHaveAccessibleDescription('Enter your password.');
      await expect(deletionPassword).toHaveAccessibleName('Current password');
      await deletionPassword.fill('test-password');
      await expect(deletionPassword).not.toHaveAttribute('aria-describedby');
      await deletionPassword.focus();
      await page.keyboard.press(tab);
      await expect(account.getByRole('button', { name: 'Permanently delete account' })).toBeFocused();
      await page.keyboard.press(tab);
      await expect(account.getByRole('button', { name: 'Cancel' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(openDelete).toBeFocused();

      await signOut.focus();
      await page.keyboard.press('Enter');
      await expect(account.getByText('Please sign in to manage your account.')).toBeVisible();
    });
  });

  test('announces verification and rejected account changes', async ({ page, request, browserName }) => {
    test.setTimeout(90_000);
    const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    const email = `account-${randomUUID()}@example.test`;
    const password = 'test-password-123';
    await withEmulatorAccount(request, email, password, async () => {
      const pageErrors: Error[] = [];
      page.on('pageerror', (error) => pageErrors.push(error));
      await page.goto('/sign-in');
      const signIn = page.locator('authn-sign-in-form');
      await signIn.getByLabel('Email').fill(email);
      await signIn.getByLabel('Password').fill(password);
      const signedIn = page.waitForResponse((result) => result.url().includes('accounts:signInWithPassword'));
      await signIn.getByLabel('Password').press('Enter');
      expect((await signedIn).ok()).toBeTruthy();
      await page.getByRole('link', { name: 'Continue to account' }).click();

      const account = page.locator('authn-account-management');
      await expect(account.getByText(`Signed in as ${email}.`)).toBeVisible();
      const verification = account.getByRole('button', { name: 'Send verification email' });
      await verification.focus();
      await page.keyboard.press('Enter');
      await expect(account.getByRole('status').filter({ hasText: 'A verification email was requested' })).toBeVisible();

      const currentPasswords = account.getByLabel('Current password');
      await currentPasswords.nth(0).focus();
      await page.keyboard.type('wrong-password');
      await page.keyboard.press(tab);
      await page.keyboard.type('new-password-123');
      await page.keyboard.press(tab);
      await expect(account.getByRole('button', { name: 'Update password' })).toBeFocused();
      const passwordRejected = page.waitForResponse((result) => result.url().includes('accounts:signInWithPassword'));
      await page.keyboard.press('Enter');
      expect((await passwordRejected).ok()).toBeFalsy();
      await expect(account.getByRole('alert')).toContainText('Could not update credentials');

      await currentPasswords.nth(1).focus();
      await page.keyboard.type('wrong-password');
      await page.keyboard.press(tab);
      await page.keyboard.type(`new-${email}`);
      await page.keyboard.press(tab);
      await expect(account.getByRole('button', { name: 'Request email change' })).toBeFocused();
      const emailRejected = page.waitForResponse((result) => result.url().includes('accounts:signInWithPassword'));
      await page.keyboard.press('Enter');
      expect((await emailRejected).ok()).toBeFalsy();
      await expect(account.getByRole('alert')).toContainText('Could not update credentials');

      const deleteButton = account.getByRole('button', { name: 'Delete account…' });
      await deleteButton.focus();
      await page.keyboard.press('Enter');
      await expect(currentPasswords.nth(2)).toBeFocused();
      await page.keyboard.type('wrong-password');
      await page.keyboard.press(tab);
      await page.keyboard.press('Enter');
      await expect(account.getByRole('alert').filter({ hasText: 'Could not delete account' })).toBeVisible();
      await expect(account.getByText(`Signed in as ${email}.`)).toBeVisible();
      expect(pageErrors).toEqual([]);
    });
  });

  test('exposes labelled recovery controls and announces the result', async ({ page, request, browserName }) => {
    const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    const address = `recovery-${randomUUID()}@example.test`;
    await withEmulatorAccount(request, address, 'test-password-123', async () => {
      await page.goto('/sign-in');
      const recovery = page.locator('authn-recovery-form');
      const email = recovery.getByRole('textbox', { name: 'Email' });
      const submit = recovery.getByRole('button', { name: 'Send recovery email' });
      await email.focus();
      await page.keyboard.type(address);
      await expect(submit).toBeEnabled();
      await page.keyboard.press(tab);
      await expect(submit).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(recovery.getByRole('status')).toContainText(
        'If an account exists for this address',
      );
    });
  });

  test('cleans up a temporary account without masking a test failure', async ({ request }) => {
    const email = `cleanup-${randomUUID()}@example.test`;
    const password = 'test-password-123';
    const primaryError = new Error('intentional account workflow failure');
    let idToken = '';

    await expect(
      withEmulatorAccount(request, email, password, async (token) => {
        idToken = token;
        throw primaryError;
      }),
    ).rejects.toBe(primaryError);

    await expect(deleteAccount(request, idToken)).rejects.toThrow();
  });
});
