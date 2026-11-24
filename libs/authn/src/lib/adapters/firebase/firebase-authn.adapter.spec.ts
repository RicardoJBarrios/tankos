import { describe, expect, it, vi } from 'vitest';
import type { Auth, User } from 'firebase/auth';
import type { AuthnIdentity } from '../../domain/authn-identity.schema';
import { AuthnError } from '../../domain/authn-error';
import type { AuthnIdentityParser } from './firebase-user-to-authn-identity';
import type { FirebaseAuthSdk } from './firebase-authn.adapter';
import { FirebaseAuthnAdapter } from './firebase-authn.adapter';

describe('FirebaseAuthnAdapter', () => {
  function createAdapter(currentUser?: User | null) {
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
      createUserWithEmailAndPassword: vi.fn().mockResolvedValue({ user }),
      signInWithEmailAndPassword: vi.fn().mockResolvedValue({ user }),
      sendEmailVerification: vi.fn().mockResolvedValue(undefined),
      sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn().mockResolvedValue(undefined),
      onAuthStateChanged: vi.fn((_auth, _listener) => unsubscribe),
    } as unknown as FirebaseAuthSdk;
    const identity: AuthnIdentity = {
      id: 'firebase-uid',
      email: 'person@example.com',
      displayName: 'Person',
    };
    const identityParser: AuthnIdentityParser = {
      parse: vi.fn(() => identity),
    };

    return {
      adapter: new FirebaseAuthnAdapter(auth, sdk, identityParser),
      auth,
      sdk,
      unsubscribe,
      identity,
      identityParser,
      user,
    };
  }

  it('delegates account creation to Firebase', async () => {
    const { adapter, auth, sdk } = createAdapter();
    const credentials = { email: 'person@example.com', password: 'secret' };

    await adapter.createAccount(credentials);

    expect(sdk.createUserWithEmailAndPassword).toHaveBeenCalledWith(
      auth,
      credentials.email,
      credentials.password,
    );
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

  it.each([
    [null, 'not-authenticated'],
    [{ uid: 'uid', email: null } as User, 'email-unavailable'],
  ])('guards missing user/email', async (currentUser, code) => {
    const { adapter, sdk } = createAdapter(currentUser);
    await expect(adapter.deleteAccount({ currentPassword: 'secret' })).rejects.toMatchObject({ code });
    expect(sdk.reauthenticateWithCredential).not.toHaveBeenCalled();
    expect(sdk.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/network-request-failed', 'network-error'],
    ['auth/requires-recent-login', 'requires-recent-login'],
    ['auth/unknown', 'operation-failed'],
  ])('maps deletion error %s', async (firebaseCode, code) => {
    const { adapter, sdk } = createAdapter();
    vi.mocked(sdk.deleteUser).mockRejectedValue({ code: firebaseCode, message: 'private provider detail' });
    await expect(adapter.deleteAccount({ currentPassword: 'secret' })).rejects.toMatchObject({ code });
    await expect(adapter.deleteAccount({ currentPassword: 'secret' })).rejects.not.toHaveProperty('message', 'private provider detail');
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
    ['auth/network-request-failed', 'network-error'],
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
    const noEmail = createAdapter({ email: null } as User);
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
    const { adapter, sdk } = createAdapter({ email: null } as User);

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
      new AuthnError('network-error'),
    );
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

  it('maps account creation errors to stable authn codes', async () => {
    const { adapter, sdk } = createAdapter();
    vi.mocked(sdk.createUserWithEmailAndPassword).mockRejectedValueOnce({
      code: 'auth/email-already-in-use',
      message: 'provider details must not escape',
    });

    await expect(
      adapter.createAccount({
        email: 'person@example.com',
        password: 'secret',
      }),
    ).rejects.toEqual(new AuthnError('email-already-in-use'));
  });

  it('maps errors without a Firebase code to a stable fallback', async () => {
    const { adapter, sdk } = createAdapter();
    vi.mocked(sdk.signOut).mockRejectedValueOnce(
      new Error('provider details must not escape'),
    );

    await expect(adapter.signOut()).rejects.toEqual(
      new AuthnError('operation-failed'),
    );
  });

  it.each([
    ['auth/user-not-found', 'operation-failed'],
    ['auth/email-already-in-use', 'operation-failed'],
    ['auth/network-request-failed', 'network-error'],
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
    },
  );

  it('emits initializing before Firebase resolves the current session', () => {
    const { adapter, auth, sdk, unsubscribe, identity, identityParser, user } =
      createAdapter();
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
