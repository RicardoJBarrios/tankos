import type { APIRequestContext } from '@playwright/test';
import { expect } from './test-fixtures';
import { runWithCleanup } from './run-with-cleanup';

/** Local Auth emulator account endpoint used by E2E setup and cleanup. */
export const accountsEndpoint = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts';

/** Creates an emulator account and returns its ID token for cleanup. */
export async function createAccount(request: APIRequestContext, email: string, password: string): Promise<string> {
  const response = await request.post(`${accountsEndpoint}:signUp?key=fake-api-key`, {
    data: { email, password, returnSecureToken: true },
  });
  expect(response.ok()).toBeTruthy();
  const body: unknown = await response.json();
  const idToken = typeof body === 'object' && body !== null && 'idToken' in body ? body.idToken : undefined;
  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw new Error('Auth emulator must return an ID token for account cleanup');
  }
  return idToken;
}

/** Deletes an emulator account using its ID token. */
export async function deleteAccount(request: APIRequestContext, idToken: string): Promise<void> {
  const response = await request.post(`${accountsEndpoint}:delete?key=fake-api-key`, { data: { idToken } });
  expect(response.ok()).toBeTruthy();
}

/**
 * Runs an E2E action with a temporary Auth emulator account.
 *
 * @param request Playwright request context connected to the local emulator.
 * @param email Unique account email.
 * @param password Account password.
 * @param run Action to run while the account exists.
 * @returns The action result.
 * @throws An AggregateError containing both errors if the action and cleanup fail.
 */
export async function withEmulatorAccount<T>(
  request: APIRequestContext,
  email: string,
  password: string,
  run: (idToken: string) => Promise<T>,
): Promise<T> {
  const idToken = await createAccount(request, email, password);

  return runWithCleanup(
    () => run(idToken),
    () => deleteAccount(request, idToken),
    'Account action and cleanup both failed',
  );
}
