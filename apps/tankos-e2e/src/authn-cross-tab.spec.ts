import { randomUUID } from 'node:crypto';
import { expect, test } from './test-fixtures';
import { accountsEndpoint, createAccount, deleteAccount } from './auth-emulator-accounts';

test('propagates session changes between tabs in the same browser context', async ({ page, context, request }) => {
  test.skip(process.env['FIREBASE_EMULATORS'] !== 'true', 'Requires local Firebase emulators');
  test.setTimeout(90_000);
  const password = 'cross-tab-password-123';
  const id = randomUUID();
  const emails = [`cross-tab-a-${id}@example.test`, `cross-tab-b-${id}@example.test`];
  const tokens: string[] = [];
  let releaseResponse!: () => void;
  const responseGate = new Promise<void>((resolve) => { releaseResponse = resolve; });
  const verificationUrl = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:sendOobCode*';

  try {
    for (const email of emails) {
      tokens.push(await createAccount(request, email, password));
    }

    const otherTab = await context.newPage();
    await page.goto('/account');
    await otherTab.goto('/sign-in');
    const account = page.locator('authn-account-management');
    await expect(account.getByText('Please sign in to manage your account.')).toBeVisible();

    const form = otherTab.locator('authn-sign-in-form');
    await form.getByLabel('Email').fill(emails[0]);
    await form.getByLabel('Password').fill(password);
    await form.getByRole('button', { name: 'Sign in' }).click();
    await expect(account.getByText(`Signed in as ${emails[0]}.`)).toBeVisible();
    await expect(otherTab.getByRole('link', { name: 'Continue to account' })).toBeVisible();

    let intercepted!: () => void;
    const responseIntercepted = new Promise<void>((resolve) => { intercepted = resolve; });
    await page.route(verificationUrl, async (route) => {
      const response = await route.fetch({ maxRedirects: 0 });
      intercepted();
      await responseGate;
      await route.fulfill({ response });
    }, { times: 1 });

    await account.getByRole('button', { name: 'Send verification email' }).click();
    await responseIntercepted;
    await otherTab.getByRole('link', { name: 'Continue to account' }).click();
    await otherTab.locator('authn-account-management').getByRole('button', { name: 'Sign out' }).click();
    await expect(account.getByText('Please sign in to manage your account.')).toBeVisible();
    await otherTab.goto('/sign-in');
    await expect(form.getByLabel('Email')).toBeVisible();
    await form.getByLabel('Email').fill(emails[1]);
    await form.getByLabel('Password').fill(password);
    await form.getByRole('button', { name: 'Sign in' }).click();
    await expect(account.getByText(`Signed in as ${emails[1]}.`)).toBeVisible();

    const lateResponse = page.waitForResponse((response) =>
      response.url().startsWith(`${accountsEndpoint}:sendOobCode`),
    );
    releaseResponse();
    expect((await lateResponse).ok()).toBeTruthy();
    await expect(account.getByRole('button', { name: 'Send verification email' })).toBeEnabled();
    await expect(account.getByText('A verification email was requested')).toHaveCount(0);
    await expect(account.getByText(`Signed in as ${emails[1]}.`)).toBeVisible();
    await expect(account.getByText(`Signed in as ${emails[0]}.`)).toHaveCount(0);
  } finally {
    releaseResponse();
    try {
      await page.unroute(verificationUrl);
    } finally {
      for (const idToken of tokens) {
        await deleteAccount(request, idToken);
      }
    }
  }
});
