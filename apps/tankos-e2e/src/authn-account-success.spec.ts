import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from './test-fixtures';
import { accountsEndpoint, createAccount, deleteAccount, withEmulatorAccount } from './auth-emulator-accounts';

for (const body of [null, {}, { idToken: '' }, { idToken: 42 }]) {
  test(`rejects invalid emulator cleanup token: ${JSON.stringify(body)}`, async () => {
    const request = {
      post: async () => ({ ok: () => true, json: async () => body }),
    } as unknown as APIRequestContext;
    await expect(createAccount(request, 'example@example.test', 'password')).rejects.toThrow(
      'Auth emulator must return an ID token for account cleanup',
    );
  });
}

test('preserves action and cleanup failures for a temporary account', async () => {
  const primaryError = new Error('action failed');
  const cleanupError = new Error('cleanup failed');
  const calls: string[] = [];
  const request = {
    post: async (url: string) => {
      calls.push(url);
      if (url.includes(':delete')) throw cleanupError;
      return { ok: () => true, json: async () => ({ idToken: 'test-token' }) };
    },
  } as unknown as APIRequestContext;

  await expect(withEmulatorAccount(request, 'example@example.test', 'password', async () => {
    throw primaryError;
  })).rejects.toMatchObject({
    message: 'Account action and cleanup both failed',
    errors: [primaryError, cleanupError],
  });
  expect(calls).toHaveLength(2);
});

test('propagates a cleanup failure after a successful temporary account action', async () => {
  const cleanupError = new Error('cleanup failed');
  const request = {
    post: async (url: string) => {
      if (url.includes(':delete')) throw cleanupError;
      return { ok: () => true, json: async () => ({ idToken: 'test-token' }) };
    },
  } as unknown as APIRequestContext;

  await expect(withEmulatorAccount(request, 'example@example.test', 'password', async () => 'done'))
    .rejects.toBe(cleanupError);
});

test('returns the temporary account action result after cleanup', async () => {
  const calls: string[] = [];
  const request = {
    post: async (url: string) => {
      calls.push(url);
      return { ok: () => true, json: async () => ({ idToken: 'test-token' }) };
    },
  } as unknown as APIRequestContext;

  await expect(withEmulatorAccount(request, 'example@example.test', 'password', async () => 'done'))
    .resolves.toBe('done');
  expect(calls).toHaveLength(2);
});

test('propagates an action failure after successful temporary account cleanup', async () => {
  const actionError = new Error('action failed');
  const calls: string[] = [];
  const request = {
    post: async (url: string) => {
      calls.push(url);
      return { ok: () => true, json: async () => ({ idToken: 'test-token' }) };
    },
  } as unknown as APIRequestContext;

  await expect(withEmulatorAccount(request, 'example@example.test', 'password', async () => {
    throw actionError;
  })).rejects.toBe(actionError);
  expect(calls).toHaveLength(2);
});

test('does not run the temporary account action or cleanup when creation fails', async () => {
  const creationError = new Error('creation failed');
  const calls: string[] = [];
  const request = {
    post: async (url: string) => {
      calls.push(url);
      throw creationError;
    },
  } as unknown as APIRequestContext;

  await expect(withEmulatorAccount(request, 'example@example.test', 'password', async () => {
    calls.push('action');
  })).rejects.toBe(creationError);
  expect(calls).toEqual([`${accountsEndpoint}:signUp?key=fake-api-key`]);
});

async function deleteTestAccount(
  request: APIRequestContext,
  addresses: string[],
  passwords: string[],
): Promise<boolean> {
  for (const email of addresses) {
    for (const password of passwords) {
      const login = await request.post(`${accountsEndpoint}:signInWithPassword?key=fake-api-key`, {
        data: { email, password, returnSecureToken: true },
      });
      if (!login.ok()) continue;
      const { idToken } = (await login.json()) as { idToken: string };
      await deleteAccount(request, idToken);
      return true;
    }
  }
  return false;
}

test('updates credentials and deletes the account using the local Auth emulator', async ({ page, request }) => {
  test.skip(process.env['FIREBASE_EMULATORS'] !== 'true', 'Requires local Firebase emulators');
  test.setTimeout(90_000);
  const id = randomUUID();
  const email = `account-success-${id}@example.test`;
  const newEmail = `account-updated-${id}@example.test`;
  const password = 'initial-password-123';
  const newPassword = 'updated-password-123';
  await createAccount(request, email, password);
  let deleted = false;
  try {
    await page.goto('/sign-in');
    const signIn = page.locator('authn-sign-in-form');
    await signIn.getByLabel('Email').fill(email);
    await signIn.getByLabel('Password').fill(password);
    const login = page.waitForResponse((response) => response.url().includes('accounts:signInWithPassword'));
    await signIn.getByRole('button', { name: 'Sign in' }).press('Enter');
    expect((await login).ok()).toBeTruthy();
    await page.getByRole('link', { name: 'Continue to account' }).press('Enter');

    const account = page.locator('authn-account-management');
    await expect(account.getByText(`Signed in as ${email}.`)).toBeVisible();
    await account.getByLabel('Current password').nth(0).fill(password);
    await account.getByLabel('New password').fill(newPassword);
    const update = page.waitForResponse((response) => response.url().includes('accounts:update'));
    await account.getByRole('button', { name: 'Update password' }).press('Enter');
    expect((await update).ok()).toBeTruthy();
    await expect(account.getByLabel('New password')).toHaveValue('');
    await expect(account.getByRole('status')).toContainText('Your password has been updated.');

    await account.getByLabel('Current password').nth(1).fill(newPassword);
    await account.getByLabel('New email').fill(newEmail);
    const emailRequest = page.waitForResponse((response) => response.url().includes('accounts:sendOobCode'));
    await account.getByRole('button', { name: 'Request email change' }).press('Enter');
    expect((await emailRequest).ok()).toBeTruthy();
    await expect(account.getByLabel('New email')).toHaveValue('');
    await expect(account.getByRole('status')).toContainText('Your email will change after verification.');
    await expect(account.getByText(`Signed in as ${email}.`)).toBeVisible();

    const codesResponse = await request.get('http://127.0.0.1:9099/emulator/v1/projects/demo-tankos/oobCodes');
    expect(codesResponse.ok()).toBeTruthy();
    const { oobCodes } = (await codesResponse.json()) as { oobCodes: { newEmail?: string; oobCode: string }[] };
    const code = oobCodes.find((entry) => entry.newEmail === newEmail)?.oobCode;
    expect(code).toBeTruthy();
    const confirmed = await request.post(`${accountsEndpoint}:update?key=fake-api-key`, { data: { oobCode: code } });
    expect(confirmed.ok()).toBeTruthy();

    await page.getByRole('button', { name: 'Refresh session' }).press('Enter');
    await expect(account.getByText(`Signed in as ${newEmail}.`)).toBeVisible();
    await account.getByRole('button', { name: 'Sign out' }).press('Enter');
    await expect(account.getByText('Please sign in to manage your account.')).toBeVisible();
    await page.goto('/sign-in');
    await signIn.getByLabel('Email').fill(newEmail);
    await signIn.getByLabel('Password').fill(newPassword);
    const newLogin = page.waitForResponse((response) => response.url().includes('accounts:signInWithPassword'));
    await signIn.getByRole('button', { name: 'Sign in' }).press('Enter');
    expect((await newLogin).ok()).toBeTruthy();
    await page.getByRole('link', { name: 'Continue to account' }).press('Enter');
    await expect(account.getByText(`Signed in as ${newEmail}.`)).toBeVisible();
    await account.getByRole('button', { name: 'Delete account…' }).press('Enter');
    await account.getByLabel('Current password').nth(2).fill(newPassword);
    const deletion = page.waitForResponse((response) => response.url().includes('accounts:delete'));
    await account.getByRole('button', { name: 'Permanently delete account' }).press('Enter');
    expect((await deletion).ok()).toBeTruthy();
    deleted = true;
    await expect(account.getByText('Please sign in to manage your account.')).toBeVisible();
    const retry = await request.post(`${accountsEndpoint}:signInWithPassword?key=fake-api-key`, {
      data: { email: newEmail, password: newPassword, returnSecureToken: true },
    });
    expect(retry.ok()).toBeFalsy();
  } finally {
    if (!deleted) {
      deleted = await deleteTestAccount(request, [newEmail, email], [newPassword, password]);
    }
    expect(deleted).toBeTruthy();
  }
});
