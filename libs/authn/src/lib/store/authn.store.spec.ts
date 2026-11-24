import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthnEmailPasswordCredentialsSchema } from '../application/ports/authn-email-password-credentials.schema';
import { AuthnError } from '../domain/authn-error';
import type { AuthnSession } from '../application/ports/authn-session';
import { AuthnSignInRuntime } from './authn-sign-in-runtime';
import { AuthnStore } from './authn.store';

describe('AuthnStore', () => {
  it('provides runtime setup through the store without eagerly loading Firebase Auth', () => {
    const loadAuth = vi.fn(async () => {
      throw new Error('Firebase Auth should remain lazy');
    });
    TestBed.configureTestingModule({
      providers: [
        AuthnStore.provideRuntime(() => loadAuth),
        { provide: AuthnSignInRuntime, useValue: { createUseCases: vi.fn(), observeSession: vi.fn(() => vi.fn()) } },
      ],
    });
    expect(TestBed.inject(AuthnStore)).toBeDefined();
    expect(loadAuth).not.toHaveBeenCalled();
  });

  function setup() {
    const signIn = vi
      .fn<(...args: unknown[]) => Promise<void>>()
      .mockResolvedValue(undefined);
    const changePassword = vi.fn().mockResolvedValue(undefined);
    const changeEmail = vi.fn().mockResolvedValue(undefined);
    const deleteAccount = vi.fn().mockResolvedValue(undefined);
    let listener: ((session: AuthnSession) => void) | undefined;
    const unsubscribe = vi.fn();
    const runtime = {
      createUseCases: vi.fn().mockResolvedValue({ signIn }),
      createCredentialChangeUseCases: vi.fn().mockResolvedValue({ changePassword, changeEmail }),
      createAccountDeletionUseCases: vi.fn().mockResolvedValue({ deleteAccount }),
      observeSession: vi.fn((next: (session: AuthnSession) => void) => {
        listener = next;
        return unsubscribe;
      }),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: AuthnSignInRuntime, useValue: runtime }],
    });
    const store = TestBed.inject(AuthnStore);
    return { store, runtime, signIn, changePassword, changeEmail, deleteAccount, listener: () => listener!, unsubscribe };
  }

  it('routes account operations through use cases and exposes operation state', async () => {
    const { store, changePassword, changeEmail, deleteAccount } = setup();
    await store.changePassword({ currentPassword: 'old', newPassword: 'new' });
    await store.changeEmail({ currentPassword: 'old', newEmail: 'person@example.com' });
    await store.deleteAccount({ currentPassword: 'old' });
    expect(changePassword).toHaveBeenCalledWith({ currentPassword: 'old', newPassword: 'new' });
    expect(changeEmail).toHaveBeenCalledWith({ currentPassword: 'old', newEmail: 'person@example.com' });
    expect(deleteAccount).toHaveBeenCalledWith({ currentPassword: 'old' });
    expect(store.credentialChangeState()).toEqual({ pending: false, error: null });
    expect(store.accountDeletionState()).toEqual({ pending: false, error: null });
  });

  it('starts initializing until the observed session resolves anonymous', () => {
    const { store, listener } = setup();
    expect(store.session()).toEqual({ status: 'initializing' });
    expect(store.identity()).toBeNull();
    listener()({ status: 'anonymous' });
    expect(store.session()).toEqual({ status: 'anonymous' });
    expect(store.identity()).toBeNull();
  });

  it('exposes identity only from an authenticated session', () => {
    const { store, listener } = setup();
    const identity = {
      id: 'user-1',
      email: 'person@example.com',
      displayName: 'Person',
    };
    listener()({ status: 'authenticated', identity });
    expect(store.session()).toEqual({ status: 'authenticated', identity });
    expect(store.identity()).toBe(identity);
  });

  it('preserves observer errors and unsubscribes on teardown', () => {
    const { store, listener, unsubscribe } = setup();
    const error = new AuthnError('operation-failed');
    listener()({ status: 'error', error });
    expect(store.session()).toEqual({ status: 'error', error });
    expect(store.identity()).toBeNull();
    TestBed.resetTestingModule();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('validates input, delegates sign-in, and reflects completion', async () => {
    const { store, runtime, signIn } = setup();
    await store.signIn({ email: 'person@example.com', password: 'secret' });
    expect(runtime.createUseCases).toHaveBeenCalledOnce();
    expect(signIn).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'secret',
    });
    expect(store.signInState()).toEqual({ pending: false, error: null });
  });

  it('reports provider-neutral failures and clears pending state', async () => {
    const { store, runtime } = setup();
    vi.mocked(runtime.createUseCases).mockRejectedValueOnce(
      new AuthnError('invalid-credentials'),
    );
    await expect(
      store.signIn({ email: 'person@example.com', password: 'secret' }),
    ).rejects.toThrow();
    expect(store.signInState()).toEqual({
      pending: false,
      error: 'invalid-credentials',
    });
  });

  it('does not call the sign-in operation for invalid credentials', async () => {
    const { store, signIn } = setup();
    await expect(
      store.signIn({ email: 'bad', password: '' }),
    ).rejects.toThrow();
    expect(
      AuthnEmailPasswordCredentialsSchema.safeParse({
        email: 'bad',
        password: '',
      }).success,
    ).toBe(false);
    expect(signIn).not.toHaveBeenCalled();
  });
});
