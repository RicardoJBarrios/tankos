import { describe, expect, it, vi } from 'vitest';
import type { Auth, User } from 'firebase/auth';
import type { AuthnIdentity } from '../../domain/authn-identity.schema';
import { AuthnError } from '../../domain/authn-error';
import type { AuthnIdentityParser } from './firebase-user-to-authn-identity';
import type { FirebaseAuthSdk } from './firebase-authn.adapter';
import { FirebaseAuthnAdapter } from './firebase-authn.adapter';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthnStore } from '../../store/authn.store';
import { provideAuthnOperationTimeout, provideAuthnRuntime, type AuthnRuntime } from '../../store/authn-runtime';

const sensitiveMutations = [
  {
    name: 'password',
    invoke: (adapter: FirebaseAuthnAdapter, guard?: () => void) =>
      adapter.changePassword({ currentPassword: 'old', newPassword: 'new' }, guard),
    mutation: (sdk: FirebaseAuthSdk) => sdk.updatePassword,
  },
  {
    name: 'email',
    invoke: (adapter: FirebaseAuthnAdapter, guard?: () => void) =>
      adapter.changeEmail({ currentPassword: 'old', newEmail: 'new@example.com' }, guard),
    mutation: (sdk: FirebaseAuthSdk) => sdk.verifyBeforeUpdateEmail,
  },
  {
    name: 'deletion',
    invoke: (adapter: FirebaseAuthnAdapter, guard?: () => void) =>
      adapter.deleteAccount({ currentPassword: 'old' }, guard),
    mutation: (sdk: FirebaseAuthSdk) => sdk.deleteUser,
  },
];

describe('FirebaseAuthnAdapter', () => {
  function createAdapter(
    currentUser?: User | null,
    observeInitialSession = true,
  ) {
    const user = {
      uid: 'firebase-uid',
      email: 'person@example.com',
      displayName: 'Person',
    } as User;
    const auth = {
      currentUser: currentUser === undefined ? user : currentUser,
    } as Auth;
    const unsubscribe = vi.fn();
    const sdk = {
      EmailAuthProvider: {
        credential: vi.fn((email, password) => ({ email, password })),
      },
      reauthenticateWithCredential: vi.fn().mockResolvedValue(undefined),
      deleteUser: vi.fn().mockResolvedValue(undefined),
      updatePassword: vi.fn().mockResolvedValue(undefined),
      verifyBeforeUpdateEmail: vi.fn().mockResolvedValue(undefined),
      signInWithEmailAndPassword: vi.fn().mockResolvedValue({ user }),
      sendEmailVerification: vi.fn().mockResolvedValue(undefined),
      sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn().mockResolvedValue(undefined),
      onAuthStateChanged: vi.fn((_auth: Auth, listener: (user: User | null) => void) => {
        listener(auth.currentUser);
        return unsubscribe;
      }),
    } as unknown as FirebaseAuthSdk;
    const identity: AuthnIdentity = {
      id: 'firebase-uid',
      email: 'person@example.com',
      displayName: 'Person',
    };
    const identityParser: AuthnIdentityParser = {
      parse: vi.fn(() => ({ ...identity, id: auth.currentUser?.uid ?? identity.id })),
    };
    const adapter = new FirebaseAuthnAdapter(auth, sdk, identityParser);
    if (observeInitialSession) {
      adapter.observeSession(() => undefined);
      vi.mocked(sdk.onAuthStateChanged).mockClear();
    }

    return {
      adapter,
      auth,
      sdk,
      unsubscribe,
      identity,
      identityParser,
      user,
    };
  }

  it.each(
    (['reauthentication', 'mutation'] as const).flatMap((stage) =>
      (['resolve', 'reject'] as const).flatMap((settlement) =>
        [false, true].map((changeIdentity) => ({ stage, settlement, changeIdentity })))),
  )(
    'retains the lock after timeout during $stage until its late $settlement (identity change: $changeIdentity)',
    async ({ stage, settlement, changeIdentity }) => {
      const { adapter, auth, sdk, user, unsubscribe } = createAdapter(undefined, false);
      let notify!: (user: User | null) => void;
      vi.mocked(sdk.onAuthStateChanged).mockImplementation((_auth, callback) => {
        notify = callback as (user: User | null) => void;
        notify(auth.currentUser);
        return unsubscribe;
      });
      let complete!: () => void;
      let fail!: (error: Error) => void;
      const delayed = () => new Promise<void>((resolve, reject) => { complete = resolve; fail = reject; });
      if (stage === 'reauthentication') {
        vi.mocked(sdk.reauthenticateWithCredential).mockImplementation(
          () => delayed() as unknown as ReturnType<FirebaseAuthSdk['reauthenticateWithCredential']>,
        );
      } else {
        vi.mocked(sdk.updatePassword).mockImplementation(() => delayed());
      }
      const noOp = async () => undefined;
      const runtime: AuthnRuntime = {
        createUseCases: async () => ({ signInValidated: noOp, requestPasswordReset: noOp }),
        createCredentialChangeUseCases: async () => ({
          changePassword: (input, guard) => adapter.changePassword(input as Parameters<FirebaseAuthnAdapter['changePassword']>[0], guard),
          changeEmail: (input, guard) => adapter.changeEmail(input as Parameters<FirebaseAuthnAdapter['changeEmail']>[0], guard),
        }),
        createAccountDeletionUseCases: async () => ({ deleteAccount: noOp }),
        createEmailVerificationUseCases: async () => ({ sendVerificationEmail: noOp }),
        signOut: noOp,
        refreshSession: noOp,
        observeSession: (listener) => adapter.observeSession(listener),
        captureSessionGuard: (id) => adapter.captureSessionGuard(id),
      };
      TestBed.configureTestingModule({
        providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(200)],
      });
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      await vi.waitFor(() => expect(store.identity()?.id).toBe('firebase-uid'));
      const operation = store.changePassword({ currentPassword: 'old', newPassword: 'new' });
      if (changeIdentity) {
        await vi.waitFor(() => expect(stage === 'mutation' ? sdk.updatePassword : sdk.reauthenticateWithCredential)
          .toHaveBeenCalledOnce(), { interval: 1 });
        const other = { ...user, uid: 'other-uid' } as User;
        Object.defineProperty(auth, 'currentUser', { value: other, configurable: true });
        notify(other);
      }
      await expect(operation).rejects.toMatchObject({ code: 'outcome-unknown' });
      expect(store.credentialChangeState()).toMatchObject({
        pending: true, error: changeIdentity ? null : 'outcome-unknown',
      });
      await expect(store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });
      expect(sdk.updatePassword).toHaveBeenCalledTimes(stage === 'mutation' ? 1 : 0);
      if (settlement === 'resolve') complete();
      else fail(new Error('late provider failure'));
      await vi.waitFor(() => expect(store.credentialChangeState().pending).toBe(false));
      expect(store.credentialChangeState().error).toBe(changeIdentity ? null : 'outcome-unknown');
      if (changeIdentity) expect(store.identity()?.id).toBe('other-uid');
      expect(sdk.updatePassword).toHaveBeenCalledTimes(stage === 'mutation' ? 1 : 0);
      await expect(store.signOut()).resolves.toBeUndefined();
    },
  );

  it.each(['verification', 'signout', 'password', 'email', 'deletion', 'refresh'] as const)(
    'rejects %s before any provider effect when currentUser changes before observation',
    async (operation) => {
      const { adapter, auth, sdk, user } = createAdapter();
      Object.defineProperty(auth, 'currentUser', { value: { ...user }, configurable: true });
      const invoke = () => {
        switch (operation) {
          case 'verification': return adapter.sendVerificationEmail();
          case 'signout': return adapter.signOut();
          case 'password': return adapter.changePassword({ currentPassword: 'old', newPassword: 'new' });
          case 'email': return adapter.changeEmail({ currentPassword: 'old', newEmail: 'new@example.com' });
          case 'deletion': return adapter.deleteAccount({ currentPassword: 'old' });
          case 'refresh': return adapter.refreshSession(user.uid, () => undefined);
        }
      };
      await expect(invoke()).rejects.toMatchObject({ code: 'operation-failed' });
      expect(sdk.reauthenticateWithCredential).not.toHaveBeenCalled();
      expect(sdk.sendEmailVerification).not.toHaveBeenCalled();
      expect(sdk.signOut).not.toHaveBeenCalled();
    },
  );

  it('invalidates captured guards and ignores callbacks from cancelled or superseded observers', () => {
    const { adapter, sdk, user } = createAdapter();
    const callbacks: Array<(user: User | null) => void> = [];
    const stops = [vi.fn(), vi.fn()];
    vi.mocked(sdk.onAuthStateChanged).mockImplementation((_auth, callback) => {
      callbacks.push(callback as (user: User | null) => void);
      return stops[callbacks.length - 1];
    });
    const first = vi.fn();
    const stopFirst = adapter.observeSession(first);
    callbacks[0](user);
    const guard = adapter.captureSessionGuard(user.uid);
    const second = vi.fn();
    const stopSecond = adapter.observeSession(second);
    callbacks[1](user);
    expect(guard).toThrow();
    stopFirst();
    stopFirst();
    expect(stops[0]).toHaveBeenCalledOnce();
    expect(stops[1]).not.toHaveBeenCalled();
    callbacks[0](null);
    expect(first).toHaveBeenCalledTimes(2);
    expect(() => adapter.captureSessionGuard(user.uid)).not.toThrow();
    stopSecond();
    stopSecond();
    expect(stops[1]).toHaveBeenCalledOnce();
    callbacks[1](user);
    expect(second).toHaveBeenCalledTimes(2);
    expect(() => adapter.captureSessionGuard(user.uid)).toThrow();
  });

  it('invalidates a guard on an observed away-and-back transition using the same object', () => {
    const { adapter, sdk, user } = createAdapter();
    let notify!: (user: User | null) => void;
    vi.mocked(sdk.onAuthStateChanged).mockImplementation((_auth, callback) => {
      notify = callback as typeof notify;
      return () => undefined;
    });
    adapter.observeSession(() => undefined);
    notify(user);
    const guard = adapter.captureSessionGuard(user.uid);
    notify(null);
    notify(user);
    expect(guard).toThrow();
  });

  it('invalidates captured guards when session observation reports an error', () => {
    const { adapter, sdk, user } = createAdapter();
    let notify!: (user: User | null) => void;
    let fail!: (error: Error) => void;
    const listener = vi.fn();
    vi.mocked(sdk.onAuthStateChanged).mockImplementation((_auth, callback, onError) => {
      notify = callback as typeof notify;
      fail = onError as typeof fail;
      return () => undefined;
    });
    adapter.observeSession(listener);
    notify(user);
    const guard = adapter.captureSessionGuard(user.uid);

    fail(new Error('observer failed'));

    expect(listener).toHaveBeenLastCalledWith({
      status: 'error',
      error: new AuthnError('operation-failed'),
    });
    expect(guard).toThrow(new AuthnError('not-authenticated'));
  });

  it.each(sensitiveMutations)(
    'does not start $name mutation after an observation error and restoration of the same user',
    async ({ invoke, mutation }) => {
      const { adapter, sdk, user } = createAdapter(undefined, false);
      let notify!: (user: User | null) => void;
      let fail!: (error: Error) => void;
      vi.mocked(sdk.onAuthStateChanged).mockImplementation((_auth, callback, onError) => {
        notify = callback as typeof notify;
        fail = onError as typeof fail;
        return () => undefined;
      });
      type Credential = Awaited<ReturnType<FirebaseAuthSdk['reauthenticateWithCredential']>>;
      let complete!: (credential: Credential) => void;
      const pending = new Promise<Credential>((resolve) => { complete = resolve; });
      vi.mocked(sdk.reauthenticateWithCredential).mockReturnValue(pending);
      const stop = adapter.observeSession(() => undefined);
      notify(user);
      const operation = invoke(adapter);
      expect(sdk.reauthenticateWithCredential).toHaveBeenCalledOnce();
      fail(new Error('observation failed'));
      notify(user);
      expect(() => adapter.captureSessionGuard(user.uid)).not.toThrow();

      complete({} as Credential);
      await expect(operation).rejects.toMatchObject({ code: 'operation-failed' });
      expect(mutation(sdk)).not.toHaveBeenCalled();
      stop();
    },
  );

  it('ignores errors from a superseded observer without invalidating the current session', () => {
    const { adapter, sdk, user } = createAdapter(undefined, false);
    const notifications: Array<(user: User | null) => void> = [];
    const failures: Array<(error: Error) => void> = [];
    vi.mocked(sdk.onAuthStateChanged).mockImplementation((_auth, callback, onError) => {
      notifications.push(callback as (user: User | null) => void);
      failures.push(onError as (error: Error) => void);
      return () => undefined;
    });
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = adapter.observeSession(first);
    notifications[0](user);
    const stopSecond = adapter.observeSession(second);
    notifications[1](user);
    const guard = adapter.captureSessionGuard(user.uid);

    failures[0](new Error('late error'));

    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
    expect(guard).not.toThrow();
    stopFirst();
    stopSecond();
  });

  it('rejects a mapped identity that does not match the Firebase UID', async () => {
    const { auth, sdk } = createAdapter();
    const adapter = new FirebaseAuthnAdapter(auth, sdk, {
      parse: () => ({ id: 'different', displayName: 'Person' }),
    });
    adapter.observeSession(() => undefined);
    await expect(adapter.sendVerificationEmail()).rejects.toMatchObject({ code: 'operation-failed' });
    expect(sdk.sendEmailVerification).not.toHaveBeenCalled();
  });

  it.each(sensitiveMutations)('distinguishes network failure before and during $name mutation', async ({ invoke, mutation }) => {
    const { adapter, sdk } = createAdapter();
    const networkFailure = { code: 'auth/network-request-failed', message: 'private provider details' };
    vi.mocked(sdk.reauthenticateWithCredential).mockRejectedValueOnce(networkFailure);
    await expect(invoke(adapter)).rejects.toEqual(new AuthnError('network-error'));
    expect(mutation(sdk)).not.toHaveBeenCalled();
    vi.mocked(mutation(sdk)).mockRejectedValueOnce(networkFailure);
    await expect(invoke(adapter)).rejects.toEqual(new AuthnError('outcome-unknown'));
    expect(mutation(sdk)).toHaveBeenCalledOnce();
  });

  it('reauthenticates before deleting the account', async () => {
    const { adapter, sdk, user } = createAdapter();
    const calls: string[] = [];
    vi.mocked(sdk.reauthenticateWithCredential).mockImplementation(async () => {
      calls.push('reauthenticate');
      return {} as never;
    });
    vi.mocked(sdk.deleteUser).mockImplementation(async () => {
      calls.push('delete');
    });
    await adapter.deleteAccount({ currentPassword: 'secret' });
    expect(sdk.EmailAuthProvider.credential).toHaveBeenCalledWith(
      user.email,
      'secret',
    );
    expect(sdk.reauthenticateWithCredential).toHaveBeenCalled();
    expect(sdk.deleteUser).toHaveBeenCalledWith(user);
    expect(calls).toEqual(['reauthenticate', 'delete']);
  });

  it.each(sensitiveMutations)(
    'does not start $name mutation if the current user changes during reauthentication',
    async ({ invoke }) => {
      const { adapter, auth, sdk, user } = createAdapter();
      let finish!: () => void;
      vi.mocked(sdk.reauthenticateWithCredential).mockReturnValueOnce(
        new Promise((resolve) => { finish = () => resolve({} as never); }),
      );
      const pending = invoke(adapter);
      expect(sdk.reauthenticateWithCredential).toHaveBeenCalledOnce();
      // Even a replacement with the same UID must not authorize the old operation.
      Object.defineProperty(auth, 'currentUser', { value: { ...user }, configurable: true });
      finish();
      await expect(pending).rejects.toMatchObject({ code: 'operation-failed' });
      expect(sdk.updatePassword).not.toHaveBeenCalled();
      expect(sdk.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
      expect(sdk.deleteUser).not.toHaveBeenCalled();
    },
  );

  it.each(sensitiveMutations)(
    'checks the session guard after reauthentication before $name mutation even when the user object is unchanged',
    async ({ invoke }) => {
      const { adapter, auth, sdk, user } = createAdapter();
      let finish!: () => void;
      let version = 0;
      const assertCurrent = () => {
        if (version !== 0) throw new Error('session changed');
      };
      vi.mocked(sdk.reauthenticateWithCredential).mockReturnValueOnce(
        new Promise((resolve) => { finish = () => resolve({} as never); }),
      );
      const pending = invoke(adapter, assertCurrent);
      Object.defineProperty(auth, 'currentUser', { value: null, configurable: true });
      version++;
      Object.defineProperty(auth, 'currentUser', { value: user, configurable: true });
      finish();
      await expect(pending).rejects.toMatchObject({ code: 'operation-failed' });
      expect(sdk.updatePassword).not.toHaveBeenCalled();
      expect(sdk.verifyBeforeUpdateEmail).not.toHaveBeenCalled();
      expect(sdk.deleteUser).not.toHaveBeenCalled();
    },
  );

  it.each([
    [null, 'not-authenticated'],
    [{ uid: 'uid', email: null, displayName: null } as User, 'email-unavailable'],
  ])('guards missing user/email', async (currentUser, code) => {
    const { adapter, sdk } = createAdapter(currentUser);
    await expect(adapter.deleteAccount({ currentPassword: 'secret' })).rejects.toMatchObject({ code });
    expect(sdk.reauthenticateWithCredential).not.toHaveBeenCalled();
    expect(sdk.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/network-request-failed', 'outcome-unknown'],
    ['auth/requires-recent-login', 'requires-recent-login'],
    ['auth/unknown', 'operation-failed'],
  ])('maps deletion error %s', async (firebaseCode, code) => {
    const { adapter, sdk } = createAdapter();
    vi.mocked(sdk.deleteUser).mockRejectedValue({ code: firebaseCode, message: 'private provider detail' });
    const error: unknown = await adapter.deleteAccount({ currentPassword: 'secret' })
      .then(() => null, (failure: unknown) => failure);
    expect(error).toMatchObject({ code });
    expect(error).not.toHaveProperty('message', 'private provider detail');
    expect(sdk.deleteUser).toHaveBeenCalledOnce();
  });

  it('delegates sign-in and sign-out to Firebase', async () => {
    const { adapter, auth, sdk } = createAdapter();
    const credentials = { email: 'person@example.com', password: 'secret' };

    await adapter.signIn(credentials);
    await adapter.signOut();

    expect(sdk.signInWithEmailAndPassword).toHaveBeenCalledWith(
      auth,
      credentials.email,
      credentials.password,
    );
    expect(sdk.signOut).toHaveBeenCalledWith(auth);
  });

  it('delegates password reset requests to Firebase', async () => {
    const { adapter, auth, sdk } = createAdapter();

    await adapter.requestPasswordReset('person@example.com');

    expect(sdk.sendPasswordResetEmail).toHaveBeenCalledWith(
      auth,
      'person@example.com',
    );
  });

  it('reauthenticates before changing the password', async () => {
    const { adapter, sdk, user } = createAdapter();
    await adapter.changePassword({
      currentPassword: 'old',
      newPassword: 'new',
    });
    expect(sdk.EmailAuthProvider.credential).toHaveBeenCalledWith(
      user.email,
      'old',
    );
    expect(sdk.reauthenticateWithCredential).toHaveBeenCalledWith(user, {
      email: user.email,
      password: 'old',
    });
    expect(sdk.updatePassword).toHaveBeenCalledWith(user, 'new');
    expect(
      vi.mocked(sdk.reauthenticateWithCredential).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(sdk.updatePassword).mock.invocationCallOrder[0]);
  });

  it('reauthenticates before requesting email verification', async () => {
    const { adapter, sdk, user } = createAdapter();
    await adapter.changeEmail({
      currentPassword: 'old',
      newEmail: 'new@example.com',
    });
    expect(sdk.reauthenticateWithCredential).toHaveBeenCalledWith(user, {
      email: user.email,
      password: 'old',
    });
    expect(sdk.verifyBeforeUpdateEmail).toHaveBeenCalledWith(
      user,
      'new@example.com',
    );
    expect(
      vi.mocked(sdk.reauthenticateWithCredential).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(sdk.verifyBeforeUpdateEmail).mock.invocationCallOrder[0],
    );
  });

  it.each([
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/network-request-failed', 'outcome-unknown'],
    ['auth/weak-password', 'weak-password'],
    ['auth/requires-recent-login', 'requires-recent-login'],
    ['auth/email-already-in-use', 'email-already-in-use'],
    ['auth/unknown', 'operation-failed'],
  ] as const)(
    'normalizes credential change error %s',
    async (firebaseCode, code) => {
      const { adapter, sdk } = createAdapter();
      vi.mocked(sdk.updatePassword).mockRejectedValueOnce({
        code: firebaseCode,
        message: 'private provider detail',
      });
      await expect(
        adapter.changePassword({ currentPassword: 'old', newPassword: 'new' }),
      ).rejects.toEqual(new AuthnError(code));
    },
  );

  it('guards credential changes without a current user or email', async () => {
    const noUser = createAdapter(null);
    await expect(
      noUser.adapter.changePassword({ currentPassword: 'x', newPassword: 'y' }),
    ).rejects.toEqual(new AuthnError('not-authenticated'));
    const noEmail = createAdapter({ uid: 'uid', email: null, displayName: null } as User);
    await expect(
      noEmail.adapter.changeEmail({
        currentPassword: 'x',
        newEmail: 'new@example.com',
      }),
    ).rejects.toEqual(new AuthnError('email-unavailable'));
    expect(noUser.sdk.reauthenticateWithCredential).not.toHaveBeenCalled();
    expect(noEmail.sdk.reauthenticateWithCredential).not.toHaveBeenCalled();
  });

  it('delegates verification email requests for the current user', async () => {
    const { adapter, sdk, user } = createAdapter();

    await adapter.sendVerificationEmail();

    expect(sdk.sendEmailVerification).toHaveBeenCalledWith(user);
  });

  it('does not call Firebase when there is no current user', async () => {
    const { adapter, sdk } = createAdapter(null);

    await expect(adapter.sendVerificationEmail()).rejects.toEqual(
      new AuthnError('not-authenticated'),
    );
    expect(sdk.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('does not call Firebase when the current user has no email', async () => {
    const { adapter, sdk } = createAdapter({ uid: 'uid', email: null, displayName: null } as User);

    await expect(adapter.sendVerificationEmail()).rejects.toEqual(
      new AuthnError('email-unavailable'),
    );
    expect(sdk.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('maps verification failures to stable authn codes', async () => {
    const { adapter, sdk } = createAdapter();
    vi.mocked(sdk.sendEmailVerification).mockRejectedValueOnce({
      code: 'auth/network-request-failed',
      message: 'provider details must not escape',
    });

    await expect(adapter.sendVerificationEmail()).rejects.toEqual(
      new AuthnError('outcome-unknown'),
    );
    expect(sdk.sendEmailVerification).toHaveBeenCalledOnce();
  });

  it.each([
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/invalid-login-credentials', 'invalid-credentials'],
    ['auth/user-not-found', 'invalid-credentials'],
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/network-request-failed', 'network-error'],
    ['auth/unrecognized-code', 'operation-failed'],
  ] as const)(
    'maps Firebase error %s to stable authn code %s',
    async (firebaseCode, authnCode) => {
      const { adapter, sdk } = createAdapter();
      vi.mocked(sdk.signInWithEmailAndPassword).mockRejectedValueOnce({
        code: firebaseCode,
        message: 'provider details must not escape',
      });

      await expect(
        adapter.signIn({ email: 'person@example.com', password: 'wrong' }),
      ).rejects.toEqual(new AuthnError(authnCode));
    },
  );

  it('maps errors without a Firebase code to a stable fallback', async () => {
    const { adapter, sdk } = createAdapter();
    vi.mocked(sdk.signOut).mockRejectedValueOnce(
      new Error('provider details must not escape'),
    );

    await expect(adapter.signOut()).rejects.toEqual(
      new AuthnError('operation-failed'),
    );
  });

  it('maps a sign-out network failure to the shared network error', async () => {
    const { adapter, sdk } = createAdapter();
    vi.mocked(sdk.signOut).mockRejectedValueOnce({
      code: 'auth/network-request-failed',
      message: 'provider details must not escape',
    });

    await expect(adapter.signOut()).rejects.toEqual(
      new AuthnError('network-error'),
    );
  });

  it.each([
    ['auth/email-already-in-use', 'operation-failed'],
    ['auth/network-request-failed', 'outcome-unknown'],
  ] as const)(
    'maps password-reset error %s without leaking account existence',
    async (firebaseCode, authnCode) => {
      const { adapter, sdk } = createAdapter();
      vi.mocked(sdk.sendPasswordResetEmail).mockRejectedValueOnce({
        code: firebaseCode,
        message: 'provider details must not escape',
      });

      await expect(
        adapter.requestPasswordReset('person@example.com'),
      ).rejects.toEqual(new AuthnError(authnCode));
      expect(sdk.sendPasswordResetEmail).toHaveBeenCalledOnce();
    },
  );

  it.each(['auth/user-not-found', 'auth/user-disabled'])(
    'treats %s like an accepted password-reset request',
    async (firebaseCode) => {
      const { adapter, sdk } = createAdapter();
      vi.mocked(sdk.sendPasswordResetEmail).mockRejectedValueOnce({ code: firebaseCode });
      await expect(adapter.requestPasswordReset('absent@example.com')).resolves.toBeUndefined();
      await expect(adapter.requestPasswordReset('present@example.com')).resolves.toBeUndefined();
    },
  );

  it('emits initializing before Firebase resolves the current session', () => {
    const { adapter, auth, sdk, unsubscribe, identity, identityParser, user } =
      createAdapter(undefined, false);
    const listener = vi.fn();
    let onAuthStateChanged:
      ((currentUser: typeof user | null) => void) | undefined;
    vi.mocked(sdk.onAuthStateChanged).mockImplementation((_auth, callback) => {
      onAuthStateChanged = callback as typeof onAuthStateChanged;

      return unsubscribe;
    });

    const stopObserving = adapter.observeSession(listener);

    expect(listener).toHaveBeenNthCalledWith(1, { status: 'initializing' });
    expect(sdk.onAuthStateChanged).toHaveBeenCalledWith(
      auth,
      expect.any(Function),
      expect.any(Function),
    );
    expect(sdk.onAuthStateChanged).toHaveBeenCalledOnce();

    onAuthStateChanged?.(user);
    expect(listener).toHaveBeenNthCalledWith(2, {
      status: 'authenticated',
      identity,
    });
    expect(identityParser.parse).toHaveBeenCalled();

    onAuthStateChanged?.(null);
    expect(listener).toHaveBeenNthCalledWith(3, { status: 'anonymous' });

    stopObserving();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('reports session observer errors with stable authn codes', () => {
    const { adapter, sdk, unsubscribe } = createAdapter();
    const listener = vi.fn();
    let onAuthError: ((error: Error) => void) | undefined;
    vi.mocked(sdk.onAuthStateChanged).mockImplementation(
      (_auth, _callback, errorCallback) => {
        onAuthError = errorCallback;

        return unsubscribe;
      },
    );
    adapter.observeSession(listener);

    onAuthError?.({ code: 'auth/network-request-failed' } as unknown as Error);

    expect(listener).toHaveBeenLastCalledWith({
      status: 'error',
      error: new AuthnError('network-error'),
    });
  });
});
