import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthnEmailPasswordCredentialsSchema } from '../application/ports/authn-email-password-credentials.schema';
import { AuthnError } from '../domain/authn-error';
import type { AuthnSession } from '../application/ports/authn-session';
import { AUTHN_RUNTIME } from './authn-runtime';
import { provideFirebaseAuthn } from '../adapters/firebase/firebase-authn-sign-in-runtime';
import { AuthnStore } from './authn.store';
import { provideAuthnOperationTimeout, provideAuthnRuntime, type AuthnRuntime, type AuthnSignInState } from '@tankos/authn';
import type { Auth, User } from 'firebase/auth';
import { FirebaseAuthnAdapter, type FirebaseAuthSdk } from '../adapters/firebase/firebase-authn.adapter';
import { AuthnEmailPasswordCredentialChangeUseCases } from '../application/use-cases/authn-email-password-credential-change.use-cases';
import { AuthnEmailPasswordAccountDeletionUseCases } from '../application/use-cases/authn-email-password-account-deletion.use-cases';
import { AuthnEmailVerificationUseCases } from '../application/use-cases/authn-email-verification.use-cases';
import { AuthnPasswordChangeSchema } from '../application/ports/authn-password-change.schema';
import { AuthnEmailChangeSchema } from '../application/ports/authn-email-change.schema';
import { AuthnEmailPasswordAccountDeletionSchema } from '../application/ports/authn-account-deletion.schema';

type Store = InstanceType<typeof AuthnStore>;

const credentialMutations = [
  {
    name: 'password',
    provider: 'changePassword' as const,
    invoke: (store: Store) => store.changePassword({ currentPassword: 'old', newPassword: 'new' }),
    error: (store: Store) => store.credentialChangeState().error,
    state: (store: Store) => store.credentialChangeState(),
  },
  {
    name: 'email',
    provider: 'changeEmail' as const,
    invoke: (store: Store) => store.changeEmail({ currentPassword: 'old', newEmail: 'new@example.com' }),
    error: (store: Store) => store.credentialChangeState().error,
    state: (store: Store) => store.credentialChangeState(),
  },
];
const accountMutations = [
  ...credentialMutations,
  {
    name: 'deletion',
    provider: 'deleteAccount' as const,
    invoke: (store: Store) => store.deleteAccount({ currentPassword: 'old' }),
    error: (store: Store) => store.accountDeletionState().error,
  },
];
const recoveryRequest = {
  name: 'recovery',
  provider: 'requestPasswordReset' as const,
  invoke: (store: Store) => store.requestPasswordReset('person@example.com'),
  error: (store: Store) => store.recovery().error,
  state: (store: Store) => store.recovery(),
};

describe('AuthnStore', () => {
  it('accepts an alternative provider through the public runtime API', async () => {
    let notify: ((session: AuthnSession) => void) | undefined;
    const signIn = vi.fn().mockResolvedValue(undefined);
    const noOp = async () => undefined;
    const runtime: AuthnRuntime = {
      createUseCases: async () => ({ signInValidated: async (credentials, guard) => { guard(); await signIn(credentials); }, requestPasswordReset: noOp }),
      createCredentialChangeUseCases: async () => ({ changePassword: noOp, changeEmail: noOp }),
      createAccountDeletionUseCases: async () => ({ deleteAccount: noOp }),
      createEmailVerificationUseCases: async () => ({ sendVerificationEmail: noOp }),
      signOut: async (assertCurrent) => { assertCurrent(); },
      refreshSession: async (_id, assertCurrent) => { assertCurrent(); },
      observeSession: (listener) => { notify = listener; return () => undefined; },
    };
    TestBed.configureTestingModule({ providers: [provideAuthnRuntime(() => runtime)] });
    const store = TestBed.inject(AuthnStore);
    const signInState: AuthnSignInState = store.signInState();
    expect(signInState).toEqual({ pending: false, error: null });
    await startSessionResource();
    notify!({ status: 'anonymous' });
    const credentials = { email: 'person@example.com', password: 'secret' };
    await store.signIn(credentials);
    expect(signIn).toHaveBeenCalledWith(credentials);
    expect(store.session().status).toBe('anonymous');
  });

  it('configures the Firebase runtime without eagerly loading Firebase Auth', () => {
    const loadAuth = vi.fn(async () => {
      throw new Error('Firebase Auth should remain lazy');
    });
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseAuthn(() => loadAuth),
        { provide: AUTHN_RUNTIME, useValue: { createUseCases: vi.fn(), observeSession: vi.fn(() => vi.fn()) } },
      ],
    });
    expect(TestBed.inject(AuthnStore)).toBeDefined();
    expect(loadAuth).not.toHaveBeenCalled();
  });

  function setup(timeoutMs?: number) {
    const signIn = vi
      .fn<(...args: unknown[]) => Promise<void>>()
      .mockResolvedValue(undefined);
    const changePassword = vi.fn().mockResolvedValue(undefined);
    const changeEmail = vi.fn().mockResolvedValue(undefined);
    const deleteAccount = vi.fn().mockResolvedValue(undefined);
    const requestPasswordReset = vi.fn().mockResolvedValue(undefined);
    const sendVerificationEmail = vi.fn().mockResolvedValue(undefined);
    const signOut = vi.fn().mockResolvedValue(undefined);
    const listeners: ((session: AuthnSession) => void)[] = [];
    const unsubscribes: ReturnType<typeof vi.fn>[] = [];
    const runtime = {
      createUseCases: vi.fn().mockResolvedValue({ signInValidated: (credentials: unknown, guard: () => void) => { guard(); return signIn(credentials); }, requestPasswordReset }),
      createEmailVerificationUseCases: vi.fn().mockResolvedValue({ sendVerificationEmail }),
      signOut,
      refreshSession: vi.fn().mockResolvedValue(undefined),
      createCredentialChangeUseCases: vi.fn().mockResolvedValue({ changePassword, changeEmail }),
      createAccountDeletionUseCases: vi.fn().mockResolvedValue({ deleteAccount }),
      observeSession: vi.fn((next: (session: AuthnSession) => void) => {
        listeners.push(next);
        const unsubscribe = vi.fn();
        unsubscribes.push(unsubscribe);
        return unsubscribe;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AUTHN_RUNTIME, useValue: runtime },
        ...(timeoutMs === undefined ? [] : [provideAuthnOperationTimeout(timeoutMs)]),
      ],
    });
    const store = TestBed.inject(AuthnStore);
    return {
      store,
      runtime,
      signIn,
      changePassword,
      changeEmail,
      deleteAccount,
      requestPasswordReset,
      sendVerificationEmail,
      signOut,
      listener: () => listeners[listeners.length - 1]!,
      listeners,
      unsubscribes,
    };
  }

  async function startSessionResource() {
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
  }

  it.each(['resolve', 'reject'] as const)(
    'keeps the account lock until a timed-out mutation later settles (%s)',
    async (settlement) => {
      const { store, listener, changePassword } = setup(10);
      await startSessionResource();
      listener()({ status: 'authenticated', identity: { id: 'user', email: 'a@example.com', displayName: 'A' } });
      let finish!: () => void;
      let fail!: (error: Error) => void;
      changePassword.mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      }));

      const result = store.changePassword({ currentPassword: 'old', newPassword: 'new' });
      await expect(result).rejects.toMatchObject({ code: 'outcome-unknown' });
      expect(store.credentialChangeState()).toMatchObject({ pending: true, error: 'outcome-unknown' });
      await expect(store.changeEmail({ currentPassword: 'old', newEmail: 'new@example.com' }))
        .rejects.toMatchObject({ code: 'operation-failed' });

      if (settlement === 'resolve') finish();
      else fail(new Error('late failure'));
      await vi.waitFor(() => expect(store.credentialChangeState().pending).toBe(false));
      expect(store.credentialChangeState().error).toBe('outcome-unknown');
    },
  );

  it.each(['resolve', 'reject'] as const)(
    'keeps sign-in locked after timeout until its provider settles (%s)',
    async (settlement) => {
      const { store, listener, signIn } = setup(10);
      await startSessionResource();
      listener()({ status: 'anonymous' });
      let finish!: () => void;
      let fail!: (error: Error) => void;
      signIn.mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      }));
      const credentials = { email: 'person@example.com', password: 'secret' };
      await expect(store.signIn(credentials)).rejects.toMatchObject({ code: 'outcome-unknown' });
      expect(store.signInState()).toMatchObject({ pending: true, error: 'outcome-unknown' });
      await expect(store.signIn(credentials)).rejects.toMatchObject({ code: 'operation-failed' });
      if (settlement === 'resolve') finish();
      else fail(new Error('late failure'));
      await vi.waitFor(() => expect(store.signInState().pending).toBe(false));
      expect(store.signInState().error).toBe('outcome-unknown');
    },
  );

  it.each(['resolve', 'reject'] as const)(
    'keeps recovery locked after timeout until its provider settles (%s)',
    async (settlement) => {
      const { store, listener, requestPasswordReset } = setup(10);
      await startSessionResource();
      listener()({ status: 'anonymous' });
      let finish!: () => void;
      let fail!: (error: Error) => void;
      requestPasswordReset.mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      }));
      await expect(store.requestPasswordReset('person@example.com')).rejects.toMatchObject({ code: 'outcome-unknown' });
      expect(store.recovery()).toMatchObject({ pending: true, error: 'outcome-unknown' });
      await expect(store.requestPasswordReset('person@example.com')).rejects.toMatchObject({ code: 'operation-failed' });
      if (settlement === 'resolve') finish();
      else fail(new Error('late failure'));
      await vi.waitFor(() => expect(store.recovery().pending).toBe(false));
      expect(store.recovery().error).toBe('outcome-unknown');
    },
  );

  it.each(['sign-in', 'recovery'] as const)(
    'does not start %s after timeout during provider preparation',
    async (kind) => {
      const { store, listener, runtime, signIn, requestPasswordReset } = setup(10);
      await startSessionResource();
      listener()({ status: 'anonymous' });
      let finish!: (cases: { signIn: typeof signIn; requestPasswordReset: typeof requestPasswordReset }) => void;
      runtime.createUseCases.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
      const result = kind === 'sign-in'
        ? store.signIn({ email: 'person@example.com', password: 'secret' })
        : store.requestPasswordReset('person@example.com');
      await expect(result).rejects.toMatchObject({ code: 'outcome-unknown' });
      finish({ signIn, requestPasswordReset });
      await vi.waitFor(() => expect(kind === 'sign-in' ? store.signInState().pending : store.recovery().pending).toBe(false));
      expect(signIn).not.toHaveBeenCalled();
      expect(requestPasswordReset).not.toHaveBeenCalled();
    },
  );

  it('captures a provider session guard before asynchronous account preparation', async () => {
    let notify!: (session: AuthnSession) => void;
    let finish!: (value: { sendVerificationEmail: () => Promise<void> }) => void;
    let valid = true;
    const sendVerificationEmail = vi.fn().mockResolvedValue(undefined);
    const captureSessionGuard = vi.fn(() => () => {
      if (!valid) throw new AuthnError('operation-failed');
    });
    TestBed.configureTestingModule({ providers: [{ provide: AUTHN_RUNTIME, useValue: {
      observeSession: (listener: (session: AuthnSession) => void) => { notify = listener; return () => undefined; },
      captureSessionGuard,
      createEmailVerificationUseCases: () => new Promise((resolve) => { finish = resolve; }),
    } }] });
    const store = TestBed.inject(AuthnStore);
    await startSessionResource();
    notify({ status: 'authenticated', identity: { id: 'same', displayName: 'Person' } });
    const pending = store.sendVerificationEmail();
    expect(captureSessionGuard).toHaveBeenCalledWith('same');
    valid = false;
    finish({ sendVerificationEmail });
    await expect(pending).rejects.toMatchObject({ code: 'operation-failed' });
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'verification', invoke: (store: Store) => store.sendVerificationEmail(), error: (store: Store) => store.verification().error },
    ...credentialMutations,
  ])(
    'reports an uncertain $name result if Firebase changes before the observer catches up',
    async ({ invoke, error }) => {
      let notify!: (user: User | null) => void;
      let finish!: () => void;
      const user = { uid: 'first', email: 'first@example.com', displayName: 'First' } as User;
      const auth = { currentUser: user } as Auth;
      const mutation = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
      const sdk = {
        onAuthStateChanged: vi.fn((_auth: Auth, callback: (value: User | null) => void) => { notify = callback; return () => undefined; }),
        EmailAuthProvider: { credential: vi.fn(() => ({})) },
        reauthenticateWithCredential: vi.fn().mockResolvedValue({}),
        sendEmailVerification: mutation,
        updatePassword: mutation,
        verifyBeforeUpdateEmail: mutation,
      } as unknown as FirebaseAuthSdk;
      const adapter = new FirebaseAuthnAdapter(auth, sdk);
      const credentials = new AuthnEmailPasswordCredentialChangeUseCases(adapter, AuthnPasswordChangeSchema, AuthnEmailChangeSchema);
      TestBed.configureTestingModule({ providers: [{ provide: AUTHN_RUNTIME, useValue: {
        observeSession: (listener: (session: AuthnSession) => void) => adapter.observeSession(listener),
        captureSessionGuard: (id: string) => adapter.captureSessionGuard(id),
        createEmailVerificationUseCases: async () => new AuthnEmailVerificationUseCases(adapter),
        createCredentialChangeUseCases: async () => credentials,
      } }] });
      const store = TestBed.inject(AuthnStore);
      await startSessionResource();
      notify(user);
      const pending = invoke(store);
      await vi.waitFor(() => expect(mutation).toHaveBeenCalledOnce());
      Object.defineProperty(auth, 'currentUser', { value: { ...user }, configurable: true });
      finish();
      await expect(pending).rejects.toMatchObject({ code: 'outcome-unknown' });
      expect(store.session().status).toBe('authenticated');
      expect(error(store)).toBe('outcome-unknown');
    },
  );

  it.each(accountMutations)(
    'prevents $name through store, use case and Firebase adapter after a session transition',
    async ({ invoke }) => {
      let notify!: (user: User | null) => void;
      let finish!: () => void;
      const user = { uid: 'same', email: 'person@example.com', displayName: 'Person' } as User;
      const auth = { currentUser: user } as Auth;
      const sdk = {
        EmailAuthProvider: { credential: vi.fn(() => ({})) },
        reauthenticateWithCredential: vi.fn(() => new Promise((resolve) => { finish = () => resolve({}); })),
        updatePassword: vi.fn(),
        verifyBeforeUpdateEmail: vi.fn(),
        deleteUser: vi.fn(),
        onAuthStateChanged: vi.fn((_auth: Auth, callback: (user: User | null) => void) => {
          notify = callback;
          return () => undefined;
        }),
      } as unknown as FirebaseAuthSdk;
      const adapter = new FirebaseAuthnAdapter(auth, sdk, { parse: () => ({ id: user.uid, email: user.email!, displayName: 'Person' }) });
      const credentialCases = new AuthnEmailPasswordCredentialChangeUseCases(adapter, AuthnPasswordChangeSchema, AuthnEmailChangeSchema);
      const deletionCases = new AuthnEmailPasswordAccountDeletionUseCases(adapter, AuthnEmailPasswordAccountDeletionSchema);
      TestBed.configureTestingModule({
        providers: [{ provide: AUTHN_RUNTIME, useValue: {
          observeSession: (listener: (session: AuthnSession) => void) => adapter.observeSession(listener),
          createCredentialChangeUseCases: async () => credentialCases,
          createAccountDeletionUseCases: async () => deletionCases,
        } }],
      });
      const store = TestBed.inject(AuthnStore);
      await startSessionResource();
      notify(user);
      const pending = invoke(store);
      await vi.waitFor(() => expect(sdk.reauthenticateWithCredential).toHaveBeenCalledOnce());
      Object.defineProperty(auth, 'currentUser', { value: null, configurable: true });
      notify(null);
      Object.defineProperty(auth, 'currentUser', { value: user, configurable: true });
      notify(user);
      finish();
      await expect(pending).rejects.toMatchObject({ code: 'operation-failed' });
      expect(sdk.updatePassword).not.toHaveBeenCalled();
      expect(sdk.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
      expect(sdk.deleteUser).not.toHaveBeenCalled();
    },
  );

  it('delegates account lifecycle actions without fabricating session changes', async () => {
    const { store, requestPasswordReset, sendVerificationEmail, signOut, listener } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    const credentials = { email: 'person@example.com', password: 'secret' };
    await store.requestPasswordReset(credentials.email);
    await store.sendVerificationEmail();
    await store.signOut();
    expect(requestPasswordReset).toHaveBeenCalledWith(credentials.email);
    expect(sendVerificationEmail).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledOnce();
    expect(store.session()).toEqual({ status: 'anonymous' });
    expect(store.signOutAction()).toEqual({ pending: false, error: null });
  });

  it('exposes an operation failure without leaving it pending', async () => {
    const { store, signOut } = setup();
    signOut.mockRejectedValueOnce(new AuthnError('network-error'));
    await expect(store.signOut()).rejects.toThrow();
    expect(store.signOutAction()).toEqual({ pending: false, error: 'network-error' });
  });

  it('keeps verification and sign-out results separate', async () => {
    const { store, sendVerificationEmail, signOut } = setup();
    sendVerificationEmail.mockRejectedValueOnce(new AuthnError('network-error'));
    await expect(store.sendVerificationEmail()).rejects.toThrow();
    expect(store.verification()).toEqual({ pending: false, error: 'network-error' });
    await store.signOut();
    expect(signOut).toHaveBeenCalledOnce();
    expect(store.signOutAction()).toEqual({ pending: false, error: null });
    expect(store.verification()).toEqual({ pending: false, error: 'network-error' });
  });

  it('does not expose an earlier session action error after a session transition', async () => {
    const { store, sendVerificationEmail, listener } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    sendVerificationEmail.mockRejectedValueOnce(new AuthnError('network-error'));
    await expect(store.sendVerificationEmail()).rejects.toThrow();
    expect(store.verification().error).toBe('network-error');
    listener()({ status: 'error', error: new AuthnError('operation-failed') });
    expect(store.verification().error).toBeNull();
    await store.signOut();
    expect(store.verification().error).toBeNull();
  });

  it('hides a late account-action failure after the session changes', async () => {
    const { store, sendVerificationEmail, listener } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    listener()({
      status: 'authenticated',
      identity: { id: 'first', email: 'a@example.com', displayName: 'A' },
    });
    let fail!: (error: Error) => void;
    sendVerificationEmail.mockReturnValueOnce(
      new Promise<void>((_, reject) => { fail = reject; }),
    );

    const pending = store.sendVerificationEmail();
    await vi.waitFor(() => expect(sendVerificationEmail).toHaveBeenCalledOnce());
    listener()({
      status: 'authenticated',
      identity: { id: 'second', email: 'b@example.com', displayName: 'B' },
    });
    fail(new AuthnError('network-error'));

    await expect(pending).rejects.toThrow();
    expect(store.verification()).toEqual({ pending: false, error: null });
  });

  it('hides completed credential and deletion errors after the same identity starts a new session', async () => {
    const { store, changePassword, deleteAccount, listener } = setup();
    const identity = { id: 'first', email: 'a@example.com', displayName: 'A' };
    await startSessionResource();
    listener()({ status: 'authenticated', identity });
    changePassword.mockRejectedValueOnce(new AuthnError('network-error'));
    deleteAccount.mockRejectedValueOnce(new AuthnError('requires-recent-login'));
    await expect(store.changePassword({ currentPassword: 'old', newPassword: 'new' })).rejects.toThrow();
    await expect(store.deleteAccount({ currentPassword: 'old' })).rejects.toThrow();
    expect(store.credentialChangeState().error).toBe('network-error');
    expect(store.accountDeletionState().error).toBe('requires-recent-login');
    listener()({ status: 'anonymous' });
    listener()({ status: 'authenticated', identity });
    expect(store.credentialChangeState().error).toBeNull();
    expect(store.accountDeletionState().error).toBeNull();
  });

  it('isolates recovery from account actions and rejects duplicate recovery', async () => {
    const { store, requestPasswordReset, signOut } = setup();
    let finish!: () => void;
    requestPasswordReset.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const first = store.requestPasswordReset('person@example.com');
    await vi.waitFor(() => expect(requestPasswordReset).toHaveBeenCalledOnce());
    expect(store.recovery().pending).toBe(true);
    await expect(store.requestPasswordReset('other@example.com')).rejects.toMatchObject({ code: 'operation-failed' });
    await store.signOut();
    expect(signOut).toHaveBeenCalledOnce();
    expect(store.signOutAction().error).toBeNull();
    finish();
    await first;
    expect(store.recovery().pending).toBe(false);
    expect(requestPasswordReset).toHaveBeenCalledTimes(1);
  });

  it('does not expose a late recovery failure to a different session', async () => {
    const { store, requestPasswordReset, listener } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    let fail!: (error: Error) => void;
    requestPasswordReset.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const pending = store.requestPasswordReset('person@example.com');
    await vi.waitFor(() => expect(requestPasswordReset).toHaveBeenCalledOnce());
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'a@example.com', displayName: 'A' } });
    expect(store.recovery().pending).toBe(true);
    fail(new AuthnError('network-error'));
    await expect(pending).rejects.toThrow();
    expect(store.recovery()).toEqual({ pending: false, error: null });
  });

  it('does not send a recovery request if the session changes while loading', async () => {
    const { store, runtime, signIn, requestPasswordReset, listener } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    let finish!: (cases: { signIn: typeof signIn; requestPasswordReset: typeof requestPasswordReset }) => void;
    runtime.createUseCases.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pending = store.requestPasswordReset('person@example.com');
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'a@example.com', displayName: 'A' } });
    finish({ signIn, requestPasswordReset });
    await expect(pending).rejects.toThrow();
    expect(requestPasswordReset).not.toHaveBeenCalled();
    expect(store.recovery()).toEqual({ pending: false, error: null });
  });

  it('rejects a recovery completion after a session change without exposing an error', async () => {
    const { store, requestPasswordReset, listener } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    let finish!: () => void;
    requestPasswordReset.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const pending = store.requestPasswordReset('person@example.com');
    await vi.waitFor(() => expect(requestPasswordReset).toHaveBeenCalledOnce());
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'a@example.com', displayName: 'A' } });
    finish();
    await expect(pending).rejects.toThrow();
    expect(store.recovery()).toEqual({ pending: false, error: null });
  });

  it('routes account operations through use cases and exposes operation state', async () => {
    const { store, changePassword, changeEmail, deleteAccount } = setup();
    await store.changePassword({ currentPassword: 'old', newPassword: 'new' });
    await store.changeEmail({ currentPassword: 'old', newEmail: 'person@example.com' });
    await store.deleteAccount({ currentPassword: 'old' });
    expect(changePassword).toHaveBeenCalledWith({ currentPassword: 'old', newPassword: 'new' }, expect.any(Function));
    expect(changeEmail).toHaveBeenCalledWith({ currentPassword: 'old', newEmail: 'person@example.com' }, expect.any(Function));
    expect(deleteAccount).toHaveBeenCalledWith({ currentPassword: 'old' }, expect.any(Function));
    expect(store.credentialChangeState()).toEqual({ pending: false, error: null });
    expect(store.accountDeletionState()).toEqual({ pending: false, error: null });
  });

  it.each(accountMutations)(
    'invalidates the $name mutation guard after the same identity returns',
    async ({ invoke, provider: providerName }) => {
      const fixture = setup();
      const { store, listener } = fixture;
      await startSessionResource();
      const identity = { id: 'same', email: 'person@example.com', displayName: 'Person' };
      listener()({ status: 'authenticated', identity });
      let finish!: () => void;
      const wait = new Promise<void>((resolve) => { finish = resolve; });
      const provider = fixture[providerName];
      provider.mockImplementationOnce(async (_input: unknown, assertCurrent: () => void) => {
        await wait;
        assertCurrent();
      });
      const pending = invoke(store);
      await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
      listener()({ status: 'anonymous' });
      listener()({ status: 'authenticated', identity });
      finish();
      await expect(pending).rejects.toMatchObject({ code: 'operation-failed' });
    },
  );

  it('blocks competing account mutations and sign-out while a mutation is in flight', async () => {
    const { store, changePassword, deleteAccount, signOut, signIn } = setup();
    let finish!: () => void;
    changePassword.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const pending = store.changePassword({});
    await vi.waitFor(() => expect(changePassword).toHaveBeenCalledOnce());
    await expect(store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });
    await expect(store.deleteAccount({})).rejects.toMatchObject({ code: 'operation-failed' });
    await expect(store.signIn({})).rejects.toMatchObject({ code: 'operation-failed' });
    expect(signOut).not.toHaveBeenCalled();
    expect(deleteAccount).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
    finish();
    await pending;
    await store.signOut();
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('discards a late failure after leaving and returning to the same identity', async () => {
    const { store, listener, changePassword } = setup();
    await startSessionResource();
    const identity = { id: 'user-1', email: 'person@example.com', displayName: 'Person' };
    listener()({ status: 'authenticated', identity });
    let fail!: (error: Error) => void;
    changePassword.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const pending = store.changePassword({});
    await vi.waitFor(() => expect(changePassword).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    listener()({ status: 'authenticated', identity });
    fail(new AuthnError('network-error'));
    await expect(pending).rejects.toThrow();
    expect(store.credentialChangeState()).toEqual({ pending: false, error: null });
  });

  it('reports an unknown outcome when a credential mutation completes after a session change', async () => {
    const { store, listener, changePassword } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
    let finish!: () => void;
    changePassword.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));

    const attempt = store.changePassword({});
    await vi.waitFor(() => expect(changePassword).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    finish();

    await expect(attempt).rejects.toMatchObject({ code: 'outcome-unknown' });
    expect(store.credentialChangeState()).toEqual({ pending: false, error: 'outcome-unknown' });
  });

  it.each(credentialMutations)('does not start a lazily loaded $name mutation after the session changes', async ({ invoke, provider }) => {
    const { store, listener, runtime, changePassword, changeEmail } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'a@example.com', displayName: 'A' } });
    let finish!: (value: Awaited<ReturnType<typeof runtime.createCredentialChangeUseCases>>) => void;
    runtime.createCredentialChangeUseCases.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pending = invoke(store);
    listener()({ status: 'authenticated', identity: { id: 'second', email: 'b@example.com', displayName: 'B' } });
    finish({ changePassword, changeEmail });
    await expect(pending).rejects.toMatchObject({ code: 'operation-failed' });
    expect({ changePassword, changeEmail }[provider]).not.toHaveBeenCalled();
    expect(store.credentialChangeState()).toEqual({ pending: false, error: null });
  });

  it('blocks account actions during sign-in and discards a late sign-in failure', async () => {
    const { store, listener, signIn, signOut } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    let reject!: (error: Error) => void;
    signIn.mockReturnValueOnce(new Promise<void>((_, fail) => { reject = fail; }));
    const attempt = store.signIn({ email: 'person@example.com', password: 'secret' });
    await vi.waitFor(() => expect(signIn).toHaveBeenCalledOnce());
    await expect(store.signOut()).rejects.toThrow();
    expect(signOut).not.toHaveBeenCalled();
    listener()({ status: 'authenticated', identity: { id: 'other', email: 'other@example.com', displayName: 'Other' } });
    reject(new AuthnError('invalid-credentials'));
    await expect(attempt).rejects.toThrow();
    expect(store.signInState()).toEqual({ pending: false, error: null });
  });

  it('does not start sign-in after a session transition during lazy setup', async () => {
    const { store, listener, runtime, signIn, requestPasswordReset } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    let finish!: (value: Awaited<ReturnType<typeof runtime.createUseCases>>) => void;
    runtime.createUseCases.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const attempt = store.signIn({ email: 'person@example.com', password: 'secret' });
    await vi.waitFor(() => expect(runtime.createUseCases).toHaveBeenCalledOnce());
    listener()({ status: 'authenticated', identity: { id: 'other', email: 'other@example.com', displayName: 'Other' } });
    finish({ signIn, requestPasswordReset });
    await expect(attempt).rejects.toThrow();
    expect(signIn).not.toHaveBeenCalled();
    expect(store.signInState()).toEqual({ pending: false, error: null });
  });

  it('accepts the expected sign-in transition but rejects a late sign-out from an older session', async () => {
    const { store, listener, signIn, signOut } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    const identity = { id: 'first', email: 'person@example.com', displayName: 'Person' };
    let finishSignIn!: () => void;
    signIn.mockReturnValueOnce(new Promise<void>((resolve) => { finishSignIn = resolve; }));
    const login = store.signIn({ email: identity.email, password: 'secret' });
    await vi.waitFor(() => expect(signIn).toHaveBeenCalledOnce());
    listener()({ status: 'authenticated', identity });
    finishSignIn();
    await expect(login).resolves.toBeUndefined();
    let finishSignOut!: () => void;
    signOut.mockReturnValueOnce(new Promise<void>((resolve) => { finishSignOut = resolve; }));
    const logout = store.signOut();
    listener()({ status: 'anonymous' });
    listener()({ status: 'authenticated', identity });
    finishSignOut();
    await expect(logout).rejects.toThrow();
    expect(store.signOutAction()).toEqual({ pending: false, error: null });
  });

  it('rejects a successful sign-in result after multiple session transitions', async () => {
    const { store, listener, signIn } = setup();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    let finish!: () => void;
    signIn.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const attempt = store.signIn({ email: 'person@example.com', password: 'secret' });
    await vi.waitFor(() => expect(signIn).toHaveBeenCalledOnce());
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'person@example.com', displayName: 'First' } });
    listener()({ status: 'anonymous' });
    listener()({ status: 'authenticated', identity: { id: 'second', email: 'other@example.com', displayName: 'Second' } });
    finish();
    await expect(attempt).rejects.toThrow();
    expect(store.signInState()).toEqual({ pending: false, error: null });
  });

  it('accepts a confirmed deletion when the anonymous event arrives before completion', async () => {
    const { store, listener, deleteAccount } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'person@example.com', displayName: 'First' } });
    let finish!: () => void;
    deleteAccount.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const attempt = store.deleteAccount({ currentPassword: 'secret' });
    await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    finish();
    await expect(attempt).resolves.toBeUndefined();
  });

  it('does not treat an anonymous event as confirmation when deletion fails', async () => {
    const { store, listener, deleteAccount } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'person@example.com', displayName: 'First' } });
    let fail!: (error: Error) => void;
    deleteAccount.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const attempt = store.deleteAccount({ currentPassword: 'secret' });
    await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    fail(new Error('provider failed'));
    await expect(attempt).rejects.toThrow('provider failed');
  });

  it.each(['before', 'after'] as const)('retains only an unknown deletion result when anonymous arrives %s the failure', async (order) => {
    const { store, listener, deleteAccount } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
    let fail!: (error: Error) => void;
    deleteAccount.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const attempt = store.deleteAccount({});
    await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledOnce());
    if (order === 'before') listener()({ status: 'anonymous' });
    fail(new AuthnError('outcome-unknown'));
    await expect(attempt).rejects.toMatchObject({ code: 'outcome-unknown' });
    if (order === 'after') listener()({ status: 'anonymous' });
    expect(store.accountDeletionState()).toEqual({ pending: false, error: 'outcome-unknown' });
    listener()({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
    expect(store.accountDeletionState().error).toBeNull();
    listener()({ status: 'anonymous' });
    expect(store.accountDeletionState().error).toBeNull();
  });

  it('does not leak a late unknown deletion to another identity or a later anonymous session', async () => {
    const { store, listener, deleteAccount } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
    let fail!: (error: Error) => void;
    deleteAccount.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const attempt = store.deleteAccount({});
    await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    listener()({ status: 'authenticated', identity: { id: 'second', displayName: 'Second' } });
    fail(new AuthnError('outcome-unknown'));
    await expect(attempt).rejects.toThrow();
    expect(store.accountDeletionState().error).toBeNull();
    listener()({ status: 'anonymous' });
    expect(store.accountDeletionState().error).toBeNull();
  });

  it.each(
    [...credentialMutations, recoveryRequest].flatMap((operation) =>
      (['before', 'after'] as const).map((order) => ({ ...operation, order })),
    ),
  )('preserves unknown $name when anonymous arrives $order failure', async ({ invoke, provider: providerName, error, state, order }) => {
    const fixture = setup();
    const { store, listener } = fixture;
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
    let fail!: (error: Error) => void;
    const method = fixture[providerName];
    method.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const attempt = invoke(store);
    await vi.waitFor(() => expect(method).toHaveBeenCalledOnce());
    if (order === 'before') listener()({ status: 'anonymous' });
    fail(new AuthnError('outcome-unknown'));
    await expect(attempt).rejects.toMatchObject({ code: 'outcome-unknown' });
    if (order === 'after') listener()({ status: 'anonymous' });
    expect(state(store)).toEqual({ pending: false, error: 'outcome-unknown' });
    listener()({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
    expect(error(store)).toBeNull();
    listener()({ status: 'anonymous' });
    expect(error(store)).toBeNull();
  });

  it.each([...credentialMutations, recoveryRequest])('does not expose a late unknown $name result to another identity', async ({ invoke, provider, state }) => {
    const fixture = setup();
    const { store, listener } = fixture;
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
    let fail!: (error: Error) => void;
    const method = fixture[provider];
    method.mockReturnValueOnce(new Promise<void>((_, reject) => { fail = reject; }));
    const attempt = invoke(store);
    await vi.waitFor(() => expect(method).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    listener()({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
    fail(new AuthnError('outcome-unknown'));
    await expect(attempt).rejects.toMatchObject({ code: 'outcome-unknown' });
    expect(state(store)).toEqual({ pending: false, error: null });
  });

  it('keeps a suspended sensitive operation locked across a session change until it settles', async () => {
    const { store, listener, deleteAccount, signIn } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
    let finish!: () => void;
    deleteAccount.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const attempt = store.deleteAccount({});
    await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    expect(store.accountDeletionState().pending).toBe(true);
    await expect(store.signIn({ email: 'a@example.com', password: 'secret' })).rejects.toThrow();
    await expect(store.deleteAccount({})).rejects.toThrow();
    expect(deleteAccount).toHaveBeenCalledOnce();
    expect(signIn).not.toHaveBeenCalled();
    finish();
    await attempt;
    expect(store.accountDeletionState().pending).toBe(false);
  });

  it('rejects a confirmed deletion after multiple session transitions', async () => {
    const { store, listener, deleteAccount } = setup();
    await startSessionResource();
    const identity = { id: 'first', email: 'person@example.com', displayName: 'First' };
    listener()({ status: 'authenticated', identity });
    let finish!: () => void;
    deleteAccount.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const attempt = store.deleteAccount({ currentPassword: 'secret' });
    await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledOnce());
    listener()({ status: 'anonymous' });
    listener()({ status: 'authenticated', identity });
    finish();
    await expect(attempt).rejects.toThrow();
  });

  it('accepts the expected anonymous transition when sign-out completes', async () => {
    const { store, listener, signOut } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'person@example.com', displayName: 'First' } });
    let finish!: () => void;
    signOut.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const attempt = store.signOut();
    listener()({ status: 'anonymous' });
    finish();
    await expect(attempt).resolves.toBeUndefined();
  });

  it('starts initializing until the observed session resolves anonymous', async () => {
    const { store, listener } = setup();
    expect(store.session()).toEqual({ status: 'initializing' });
    expect(store.identity()).toBeNull();
    await startSessionResource();
    listener()({ status: 'anonymous' });
    expect(store.session()).toEqual({ status: 'anonymous' });
    expect(store.identity()).toBeNull();
  });

  it('exposes identity only from an authenticated session', async () => {
    const { store, listener } = setup();
    await startSessionResource();
    const identity = {
      id: 'user-1',
      email: 'person@example.com',
      displayName: 'Person',
    };
    listener()({ status: 'authenticated', identity });
    expect(store.session()).toEqual({ status: 'authenticated', identity });
    expect(store.identity()).toBe(identity);
  });

  it('preserves observer errors and unsubscribes on teardown', async () => {
    const { store, listener, unsubscribes } = setup();
    await startSessionResource();
    const error = new AuthnError('operation-failed');
    listener()({ status: 'error', error });
    expect(store.session()).toEqual({ status: 'error', error });
    expect(store.identity()).toBeNull();
    TestBed.resetTestingModule();
    expect(unsubscribes[0]).toHaveBeenCalledOnce();
  });

  it('does not start a session listener after the store is destroyed', () => {
    const { runtime } = setup();
    TestBed.resetTestingModule();
    expect(runtime.observeSession).not.toHaveBeenCalled();
  });

  it('exposes a neutral error when starting the session listener fails', async () => {
    const { store, runtime } = setup();
    runtime.observeSession.mockImplementationOnce(() => {
      throw new Error('provider details');
    });
    await startSessionResource();
    expect(store.session()).toMatchObject({
      status: 'error',
      error: { code: 'operation-failed' },
    });
  });

  it('retries a failed observer, unsubscribes the old one and ignores its late events', async () => {
    const { store, runtime, listener, listeners, unsubscribes } = setup();
    await startSessionResource();
    const oldListener = listeners[0];
    oldListener({ status: 'error', error: new AuthnError('network-error') });
    expect(store.retrySessionObservation()).toBe(true);
    await startSessionResource();
    expect(runtime.observeSession).toHaveBeenCalledTimes(2);
    expect(unsubscribes[0]).toHaveBeenCalledOnce();
    expect(unsubscribes[1]).not.toHaveBeenCalled();
    listener()({ status: 'anonymous' });
    oldListener({ status: 'authenticated', identity: { id: 'stale', displayName: 'Stale' } });
    expect(store.session()).toEqual({ status: 'anonymous' });
    expect(store.retrySessionObservation()).toBe(false);
  });

  it('retries after the observer throws during registration', async () => {
    const { store, runtime, listener } = setup();
    runtime.observeSession.mockImplementationOnce(() => { throw new Error('registration failed'); });
    await startSessionResource();
    expect(store.session().status).toBe('error');
    expect(store.retrySessionObservation()).toBe(true);
    await startSessionResource();
    listener()({ status: 'anonymous' });
    expect(store.session().status).toBe('anonymous');
  });

  it('resubscribes after refreshing the session to observe updated identity data', async () => {
    const { store, runtime, listener, unsubscribes } = setup();
    await startSessionResource();
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'old@example.com', displayName: 'First' } });
    await store.refreshSession();
    expect(runtime.refreshSession).toHaveBeenCalledOnce();
    await startSessionResource();
    expect(unsubscribes[0]).toHaveBeenCalledOnce();
    listener()({ status: 'authenticated', identity: { id: 'first', email: 'new@example.com', displayName: 'First' } });
    expect(store.identity()?.email).toBe('new@example.com');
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
