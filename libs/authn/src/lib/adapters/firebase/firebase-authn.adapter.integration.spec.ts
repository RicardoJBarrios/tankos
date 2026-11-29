/// <reference lib="es2021.promise" />
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthnStore, provideAuthnOperationTimeout, provideAuthnRuntime, type AuthnRuntime } from '@tankos/authn';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  inMemoryPersistence,
  initializeAuth,
  signInWithEmailAndPassword,
  type Auth,
} from 'firebase/auth';
import type { AuthnSession } from '../../application/ports/authn-session';
import { AuthnError } from '../../domain/authn-error';
import { waitWithTimeout } from '../../store/wait-with-timeout';
import { createFirebaseAuthnAdapter, FirebaseAuthnAdapter } from './firebase-authn.adapter';

const PROJECT_ID = 'demo-tankos';
const AUTH_EMULATOR_URL = 'http://127.0.0.1:9099';
const EMULATOR_READY_TIMEOUT_MS = 45_000;
const EMULATOR_RETRY_INTERVAL_MS = 250;

interface SessionQueue {
  next(): Promise<AuthnSession>;
  stop(): void;
}

async function waitForAuthEmulator(): Promise<void> {
  const deadline = Date.now() + EMULATOR_READY_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      await fetch(AUTH_EMULATOR_URL);
      return;
    } catch {
      await new Promise((resolve) =>
        setTimeout(resolve, EMULATOR_RETRY_INTERVAL_MS),
      );
    }
  }

  throw new Error(
    `Firebase Auth Emulator did not become ready at ${AUTH_EMULATOR_URL}.`,
  );
}

function observeSessions(
  observe: (listener: (session: AuthnSession) => void) => () => void,
): SessionQueue {
  const buffered: AuthnSession[] = [];
  const waiting: Array<(session: AuthnSession) => void> = [];

  const stop = observe((session) => {
    const resolve = waiting.shift();

    if (resolve) {
      resolve(session);
    } else {
      buffered.push(session);
    }
  });

  return {
    next: () => {
      const session = buffered.shift();

      if (session) {
        return Promise.resolve(session);
      }

      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          const index = waiting.indexOf(onSession);

          if (index >= 0) {
            waiting.splice(index, 1);
          }

          reject(new Error('Timed out waiting for an auth session update.'));
        }, EMULATOR_READY_TIMEOUT_MS);

        const onSession = (nextSession: AuthnSession) => {
          clearTimeout(timeout);
          resolve(nextSession);
        };

        waiting.push(onSession);
      });
    },
    stop,
  };
}

async function nextSessionWithStatus(
  queue: SessionQueue,
  status: AuthnSession['status'],
): Promise<AuthnSession> {
  while (true) {
    const session = await queue.next();

    if (session.status === status) {
      return session;
    }
  }
}

async function cleanupIntegrationFixture(
  removeUser: () => Promise<void>,
  removeApp: () => Promise<void>,
): Promise<void> {
  try {
    await removeUser();
  } catch (userError) {
    try {
      await removeApp();
    } catch (appError) {
      throw new AggregateError([userError, appError], 'User deletion and app cleanup both failed');
    }
    throw userError;
  }
  await removeApp();
}

it('attempts app cleanup and preserves both teardown failures', async () => {
  const userError = new Error('user deletion failed');
  const appError = new Error('app deletion failed');
  const removeUser = vi.fn().mockRejectedValue(userError);
  const removeApp = vi.fn().mockRejectedValue(appError);

  const error = await cleanupIntegrationFixture(removeUser, removeApp).catch((failure: unknown) => failure);
  expect(removeUser).toHaveBeenCalledOnce();
  expect(removeApp).toHaveBeenCalledOnce();
  expect(error).toBeInstanceOf(AggregateError);
  expect((error as AggregateError).errors).toEqual([userError, appError]);
});

it('preserves a single teardown failure and always attempts app cleanup', async () => {
  const userError = new Error('user deletion failed');
  const appError = new Error('app deletion failed');
  const removeApp = vi.fn().mockResolvedValue(undefined);
  await expect(cleanupIntegrationFixture(() => Promise.reject(userError), removeApp)).rejects.toBe(userError);
  expect(removeApp).toHaveBeenCalledOnce();
  await expect(cleanupIntegrationFixture(() => Promise.resolve(), () => Promise.reject(appError))).rejects.toBe(appError);
  await expect(cleanupIntegrationFixture(() => Promise.resolve(), () => Promise.resolve())).resolves.toBeUndefined();
});

describe('FirebaseAuthnAdapter with the Auth Emulator', () => {
  let app: FirebaseApp;
  let auth: Auth;
  let testCredentials: { email: string; password: string } | undefined;

  beforeAll(async () => {
    await waitForAuthEmulator();

    app = initializeApp(
      {
        apiKey: 'demo-api-key',
        appId: '1:1234567890:web:authn-integration',
        authDomain: `${PROJECT_ID}.firebaseapp.com`,
        projectId: PROJECT_ID,
      },
      `authn-integration-${crypto.randomUUID()}`,
    );
    auth = initializeAuth(app, { persistence: inMemoryPersistence });
    connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
  }, EMULATOR_READY_TIMEOUT_MS + 5_000);

  afterAll(async () => {
    await cleanupIntegrationFixture(async () => {
      if (auth && testCredentials) {
        const user =
          auth.currentUser ??
          (
            await signInWithEmailAndPassword(
              auth,
              testCredentials.email,
              testCredentials.password,
            ).catch(() => undefined)
          )?.user;

        await user?.delete();
        await auth.signOut();
      }
    }, async () => {
      if (app) await deleteApp(app);
    });
  });

  it('signs in a provisioned account, requests password reset, restores and ends sessions', async () => {
    const adapter = await createFirebaseAuthnAdapter(auth);
    const sessions = observeSessions((listener) =>
      adapter.observeSession(listener),
    );
    testCredentials = {
      email: `authn-${crypto.randomUUID()}@example.test`,
      password: 'Emulator-Test-Password-26!',
    };
    const { email, password } = testCredentials;
    let currentEmail = email;

    try {
      expect((await sessions.next()).status).toBe('initializing');
      expect((await nextSessionWithStatus(sessions, 'anonymous')).status).toBe(
        'anonymous',
      );

      const fixture = await fetch(`${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      });
      expect(fixture.ok).toBe(true);
      const signedIn = nextSessionWithStatus(sessions, 'authenticated');
      await adapter.signIn({ email, password });
      expect(await signedIn).toMatchObject({
        status: 'authenticated',
        identity: { email, displayName: expect.any(String) },
      });

      // Let the real emulator reauthenticate, then hold its result at the SDK boundary.
      const sdk = await import('firebase/auth');
      let releaseReauthentication!: () => void;
      let reauthenticated!: () => void;
      const held = new Promise<void>((resolve) => { releaseReauthentication = resolve; });
      const completed = new Promise<void>((resolve) => { reauthenticated = resolve; });
      const updatePassword = vi.fn(sdk.updatePassword);
      const delayedAdapter = new FirebaseAuthnAdapter(auth, {
        ...sdk,
        updatePassword,
        reauthenticateWithCredential: async (...args) => {
          const result = await sdk.reauthenticateWithCredential(...args);
          reauthenticated();
          await held;
          return result;
        },
      });
      const delayedSessions = observeSessions((listener) => delayedAdapter.observeSession(listener));
      try {
        await nextSessionWithStatus(delayedSessions, 'authenticated');
        let expired = false;
        const mutation = delayedAdapter.changePassword(
          { currentPassword: password, newPassword: 'Not-Applied-Password-26!' },
          () => { if (expired) throw new AuthnError('operation-failed'); },
        );
        const mutationResult = expect(mutation).rejects.toMatchObject({ code: 'operation-failed' });
        await completed;
        await expect(waitWithTimeout(mutation, 20, () => { expired = true; }))
          .resolves.toEqual({ status: 'timed-out' });
        expect(updatePassword).not.toHaveBeenCalled();
        releaseReauthentication();
        await mutationResult;
        expect(updatePassword).not.toHaveBeenCalled();
      } finally {
        releaseReauthentication();
        delayedSessions.stop();
      }

      let releaseStoreReauthentication!: () => void;
      let storeReauthenticated!: () => void;
      const storeHeld = new Promise<void>((resolve) => { releaseStoreReauthentication = resolve; });
      const storeCompleted = new Promise<void>((resolve) => { storeReauthenticated = resolve; });
      let releaseMutation!: () => void;
      let mutationApplied!: () => void;
      const mutationHeld = new Promise<void>((resolve) => { releaseMutation = resolve; });
      const mutationCompleted = new Promise<void>((resolve) => { mutationApplied = resolve; });
      let holdStoreSignOut = false;
      let releaseStoreSignOut!: () => void;
      let storeSignOutStarted!: () => void;
      const storeSignOutHeld = new Promise<void>((resolve) => { releaseStoreSignOut = resolve; });
      const storeSignOutCompleted = new Promise<void>((resolve) => { storeSignOutStarted = resolve; });
      let holdReload = false;
      let releaseReload!: () => void;
      let reloadCompleted!: () => void;
      const reloadHeld = new Promise<void>((resolve) => { releaseReload = resolve; });
      const reloadStarted = new Promise<void>((resolve) => { reloadCompleted = resolve; });
      let holdMutation = false;
      const intermediatePassword = 'Applied-Emulator-Password-28!';
      const storeUpdatePassword = vi.fn(async (...args: Parameters<typeof sdk.updatePassword>) => {
        await sdk.updatePassword(...args);
        if (holdMutation) {
          testCredentials!.password = intermediatePassword;
          mutationApplied();
          await mutationHeld;
        }
      });
      const storeAdapter = new FirebaseAuthnAdapter(auth, {
        ...sdk,
        updatePassword: storeUpdatePassword,
        signOut: async (...args: Parameters<typeof sdk.signOut>) => {
          await sdk.signOut(...args);
          if (holdStoreSignOut) {
            storeSignOutStarted();
            await storeSignOutHeld;
          }
        },
        reauthenticateWithCredential: async (...args) => {
          const result = await sdk.reauthenticateWithCredential(...args);
          storeReauthenticated();
          await storeHeld;
          return result;
        },
      });
      const noOp = async () => undefined;
      const runtime: AuthnRuntime = {
        createUseCases: async () => ({ signInValidated: noOp, requestPasswordReset: noOp }),
        createCredentialChangeUseCases: async () => ({
          changePassword: (input, guard) => storeAdapter.changePassword(input as Parameters<FirebaseAuthnAdapter['changePassword']>[0], guard),
          changeEmail: (input, guard) => storeAdapter.changeEmail(input as Parameters<FirebaseAuthnAdapter['changeEmail']>[0], guard),
        }),
        createAccountDeletionUseCases: async () => ({ deleteAccount: noOp }),
        createEmailVerificationUseCases: async () => ({ sendVerificationEmail: noOp }),
        signOut: async (guard) => {
          guard();
          if (holdStoreSignOut) await storeAdapter.signOut();
        },
        refreshSession: (id, guard) => storeAdapter.refreshSession(id, guard),
        observeSession: (listener) => storeAdapter.observeSession(listener),
        captureSessionGuard: (id) => storeAdapter.captureSessionGuard(id),
      };
      TestBed.configureTestingModule({
        providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(1_000)],
      });
      try {
        const store = TestBed.inject(AuthnStore);
        TestBed.tick();
        await TestBed.inject(ApplicationRef).whenStable();
        await vi.waitFor(() => expect(store.identity()?.email).toBe(email));
        const operation = store.changePassword({
          currentPassword: password, newPassword: 'Not-Applied-Password-27!',
        });
        const timeoutResult = expect(operation).rejects.toMatchObject({ code: 'outcome-unknown' });
        await storeCompleted;
        await timeoutResult;
        expect(store.credentialChangeState()).toMatchObject({ pending: true, error: 'outcome-unknown' });
        await expect(store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });
        expect(storeUpdatePassword).not.toHaveBeenCalled();
        releaseStoreReauthentication();
        await vi.waitFor(() => expect(store.credentialChangeState().pending).toBe(false));
        expect(store.credentialChangeState().error).toBe('outcome-unknown');
        expect(storeUpdatePassword).not.toHaveBeenCalled();
        await expect(store.signOut()).resolves.toBeUndefined();

        holdMutation = true;
        const lateMutation = store.changePassword({
          currentPassword: password, newPassword: intermediatePassword,
        });
        const lateTimeout = expect(lateMutation).rejects.toMatchObject({ code: 'outcome-unknown' });
        await mutationCompleted;
        await lateTimeout;
        expect(store.credentialChangeState()).toMatchObject({ pending: true, error: 'outcome-unknown' });
        await expect(store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });
        expect(storeUpdatePassword).toHaveBeenCalledOnce();
        testCredentials.password = intermediatePassword;
        await sdk.signOut(auth);
        await vi.waitFor(() => expect(store.session().status).toBe('anonymous'));
        await sdk.signInWithEmailAndPassword(auth, email, intermediatePassword);
        await vi.waitFor(() => expect(store.session().status).toBe('authenticated'));
        expect(store.identity()?.id).toBe(auth.currentUser?.uid);
        expect(store.credentialChangeState()).toMatchObject({ pending: true, error: null });
        await expect(store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });
        releaseMutation();
        await vi.waitFor(() => expect(store.credentialChangeState().pending).toBe(false));
        expect(store.credentialChangeState().error).toBeNull();
        expect(store.identity()?.id).toBe(auth.currentUser?.uid);
        expect(storeUpdatePassword).toHaveBeenCalledOnce();
        if (!auth.currentUser) throw new Error('Expected an authenticated emulator user');
        await sdk.updatePassword(auth.currentUser, password);
        testCredentials.password = password;

        const reloadUser = auth.currentUser;
        if (!reloadUser) throw new Error('Expected an authenticated emulator user');
        const originalReload = reloadUser.reload.bind(reloadUser);
        const originalGetIdToken = reloadUser.getIdToken.bind(reloadUser);
        const getIdToken = vi.fn(originalGetIdToken);
        reloadUser.getIdToken = getIdToken;
        reloadUser.reload = async () => {
          await originalReload();
          if (holdReload) {
            reloadCompleted();
            await reloadHeld;
          }
        };
        holdReload = true;
        const refresh = store.refreshSession();
        const refreshTimeout = expect(refresh).rejects.toMatchObject({ code: 'operation-failed' });
        await reloadStarted;
        await refreshTimeout;
        expect(store.sessionRefresh()).toMatchObject({ pending: true, error: 'operation-failed' });
        await expect(store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });
        expect(getIdToken.mock.calls.every(([forceRefresh]) => forceRefresh !== true)).toBe(true);
        releaseReload();
        await vi.waitFor(() => expect(store.sessionRefresh().pending).toBe(false));
        expect(store.sessionRefresh().error).toBe('operation-failed');
        expect(getIdToken.mock.calls.every(([forceRefresh]) => forceRefresh !== true)).toBe(true);
        holdReload = false;
        reloadUser.reload = originalReload;
        reloadUser.getIdToken = originalGetIdToken;

        const failedTokenRefresh = vi.fn(async (forceRefresh?: boolean) => {
          if (forceRefresh) throw { code: 'auth/network-request-failed' };
          return originalGetIdToken(forceRefresh);
        });
        reloadUser.getIdToken = failedTokenRefresh;
        try {
          await expect(store.refreshSession()).rejects.toMatchObject({ code: 'operation-failed' });
          expect(failedTokenRefresh).toHaveBeenCalledWith(true);
          expect(store.sessionRefresh()).toMatchObject({ pending: false, error: 'operation-failed' });
          expect(store.identity()?.id).toBe(reloadUser.uid);
        } finally {
          reloadUser.getIdToken = originalGetIdToken;
        }

        holdStoreSignOut = true;
        const signOutOperation = store.signOut();
        const signOutTimeout = expect(signOutOperation).rejects.toMatchObject({ code: 'outcome-unknown' });
        await storeSignOutCompleted;
        await vi.waitFor(() => expect(store.session().status).toBe('anonymous'));
        await signOutTimeout;
        expect(store.signOutAction()).toMatchObject({ pending: true, error: null });
        await expect(store.signIn({ email, password })).rejects.toMatchObject({ code: 'operation-failed' });
        releaseStoreSignOut();
        await vi.waitFor(() => expect(store.signOutAction().pending).toBe(false));
        expect(store.session().status).toBe('anonymous');
        holdStoreSignOut = false;
        await sdk.signInWithEmailAndPassword(auth, email, password);
        await vi.waitFor(() => expect(store.identity()?.email).toBe(email));

        const changedEmail = `authn-verified-${crypto.randomUUID()}@example.test`;
        const codesBefore = await fetch(`${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`)
          .then((response) => response.json()) as {
            oobCodes: Array<{ oobCode: string; requestType: string }>;
          };
        const oldCodes = new Set(codesBefore.oobCodes.map(({ oobCode }) => oobCode));
        await store.changeEmail({ currentPassword: password, newEmail: changedEmail });
        expect(store.identity()?.email).toBe(email);

        const codesAfter = await fetch(`${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`)
          .then((response) => response.json()) as {
            oobCodes: Array<{ oobCode: string; requestType: string }>;
          };
        const changeCode = codesAfter.oobCodes.find(({ oobCode, requestType }) =>
          requestType === 'VERIFY_AND_CHANGE_EMAIL' && !oldCodes.has(oobCode));
        if (!changeCode) throw new Error('Auth Emulator did not issue a verify-and-change-email code');
        await sdk.applyActionCode(auth, changeCode.oobCode);
        expect(store.identity()?.email).toBe(email);
        await store.refreshSession();
        await vi.waitFor(() => expect(store.identity()?.email).toBe(changedEmail));
        expect(auth.currentUser?.emailVerified).toBe(true);
        currentEmail = changedEmail;
        testCredentials.email = changedEmail;
      } finally {
        releaseStoreReauthentication();
        releaseMutation();
        releaseStoreSignOut();
        releaseReload();
        TestBed.resetTestingModule();
      }

      await adapter.sendVerificationEmail();
      await adapter.requestPasswordReset(currentEmail);
      await expect(adapter.requestPasswordReset(`absent-${crypto.randomUUID()}@example.test`)).resolves.toBeUndefined();
      const updatedPassword = 'Emulator-Test-Password-27!';
      await expect(adapter.changePassword({
        currentPassword: 'Incorrect-Password-26!',
        newPassword: updatedPassword,
      })).rejects.toMatchObject({ code: 'invalid-credentials' });
      await adapter.changePassword({
        currentPassword: password,
        newPassword: updatedPassword,
      });
      testCredentials.password = updatedPassword;
      await adapter.changeEmail({
        currentPassword: updatedPassword,
        newEmail: `authn-updated-${crypto.randomUUID()}@example.test`,
      });

      const identityId = auth.currentUser?.uid;
      if (!identityId) throw new Error('Expected an authenticated emulator user');
      const previousGuard = adapter.captureSessionGuard(identityId);
      const signedOutSession = nextSessionWithStatus(sessions, 'anonymous');
      await adapter.signOut();
      expect((await signedOutSession).status).toBe('anonymous');
      expect(previousGuard).toThrow();

      const signedInSession = nextSessionWithStatus(sessions, 'authenticated');
      await adapter.signIn({ email: currentEmail, password: updatedPassword });
      expect((await signedInSession).status).toBe('authenticated');
      expect(auth.currentUser?.uid).toBe(identityId);
      expect(previousGuard).toThrow();
      expect(() => adapter.captureSessionGuard(identityId)()).not.toThrow();

      const deletedSession = nextSessionWithStatus(sessions, 'anonymous');
      await adapter.deleteAccount({ currentPassword: updatedPassword });
      expect((await deletedSession).status).toBe('anonymous');
    } finally {
      sessions.stop();
    }
  }, EMULATOR_READY_TIMEOUT_MS + 10_000);

  it('keeps account deletion pending after the emulator signs out but before the SDK promise settles', async () => {
    const email = `authn-delete-${crypto.randomUUID()}@example.test`;
    const password = 'Emulator-Delete-Password-29!';
    testCredentials = { email, password };
    await (await import('firebase/auth')).createUserWithEmailAndPassword(auth, email, password);

    const sdk = await import('firebase/auth');
    let releaseDelete!: () => void;
    let signalDeleted!: () => void;
    const held = new Promise<void>((resolve) => { releaseDelete = resolve; });
    const deleted = new Promise<void>((resolve) => { signalDeleted = resolve; });
    const adapter = new FirebaseAuthnAdapter(auth, {
      ...sdk,
      deleteUser: async (user) => {
        await sdk.deleteUser(user);
        signalDeleted();
        await held;
      },
    });
    const noOp = async () => undefined;
    const runtime: AuthnRuntime = {
      createUseCases: async () => ({
        signInValidated: async (_credentials, assertCurrent) => { assertCurrent(); },
        requestPasswordReset: noOp,
      }),
      createCredentialChangeUseCases: async () => ({ changePassword: noOp, changeEmail: noOp }),
      createAccountDeletionUseCases: async () => ({
        deleteAccount: (input, assertCurrent) => adapter.deleteAccount(
          input as Parameters<FirebaseAuthnAdapter['deleteAccount']>[0],
          assertCurrent,
        ),
      }),
      createEmailVerificationUseCases: async () => ({ sendVerificationEmail: noOp }),
      signOut: async (assertCurrent) => {
        assertCurrent();
        await adapter.signOut();
      },
      refreshSession: (identityId, assertCurrent) => adapter.refreshSession(identityId, assertCurrent),
      observeSession: (listener) => adapter.observeSession(listener),
      captureSessionGuard: (identityId) => adapter.captureSessionGuard(identityId),
    };

    TestBed.configureTestingModule({
      providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(2_000)],
    });
    try {
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      await vi.waitFor(() => expect(store.identity()?.email).toBe(email));

      const deletion = store.deleteAccount({ currentPassword: password });
      const deletionTimeout = expect(deletion).rejects.toMatchObject({ code: 'outcome-unknown' });
      await deleted;
      await vi.waitFor(() => expect(store.session().status).toBe('anonymous'));
      await deletionTimeout;
      expect(store.accountDeletionState()).toMatchObject({ pending: true, error: 'outcome-unknown' });
      await expect(store.signIn({ email, password })).rejects.toMatchObject({ code: 'operation-failed' });

      releaseDelete();
      await vi.waitFor(() => expect(store.accountDeletionState().pending).toBe(false));
      expect(store.accountDeletionState().error).toBe('outcome-unknown');
      expect(store.session().status).toBe('anonymous');
    } finally {
      releaseDelete();
      TestBed.resetTestingModule();
    }
  }, EMULATOR_READY_TIMEOUT_MS + 10_000);

  it('tracks verification email success and provider failure through the store', async () => {
    const email = `authn-verification-${crypto.randomUUID()}@example.test`;
    const password = 'Emulator-Verification-Password-30!';
    testCredentials = { email, password };
    await (await import('firebase/auth')).createUserWithEmailAndPassword(auth, email, password);

    const sdk = await import('firebase/auth');
    let holdVerificationResult = true;
    let rejectNextVerification = false;
    let releaseVerification!: () => void;
    let signalVerificationSent!: () => void;
    const verificationHeld = new Promise<void>((resolve) => { releaseVerification = resolve; });
    const verificationSent = new Promise<void>((resolve) => { signalVerificationSent = resolve; });
    const adapter = new FirebaseAuthnAdapter(auth, {
      ...sdk,
      sendEmailVerification: async (...args: Parameters<typeof sdk.sendEmailVerification>) => {
        if (rejectNextVerification) {
          rejectNextVerification = false;
          throw { code: 'auth/network-request-failed' };
        }
        await sdk.sendEmailVerification(...args);
        if (holdVerificationResult) {
          signalVerificationSent();
          await verificationHeld;
        }
      },
    });
    const noOp = async () => undefined;
    const runtime: AuthnRuntime = {
      createUseCases: async () => ({
        signInValidated: async (_credentials, assertCurrent) => { assertCurrent(); },
        requestPasswordReset: noOp,
      }),
      createCredentialChangeUseCases: async () => ({ changePassword: noOp, changeEmail: noOp }),
      createAccountDeletionUseCases: async () => ({ deleteAccount: noOp }),
      createEmailVerificationUseCases: async () => ({
        sendVerificationEmail: () => adapter.sendVerificationEmail(),
      }),
      signOut: async (assertCurrent) => {
        assertCurrent();
        await adapter.signOut();
      },
      refreshSession: (identityId, assertCurrent) => adapter.refreshSession(identityId, assertCurrent),
      observeSession: (listener) => adapter.observeSession(listener),
      captureSessionGuard: (identityId) => adapter.captureSessionGuard(identityId),
    };

    TestBed.configureTestingModule({
      providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(5_000)],
    });
    try {
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      await vi.waitFor(() => expect(store.identity()?.email).toBe(email));
      const codesBefore = await fetch(`${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`)
        .then((response) => response.json()) as {
          oobCodes: Array<{ email: string; oobCode: string; requestType: string }>;
        };
      const previousCodes = new Set(codesBefore.oobCodes.map(({ oobCode }) => oobCode));

      const send = store.sendVerificationEmail();
      const sendResult = expect(send).resolves.toBeUndefined();
      await verificationSent;
      const codesAfter = await fetch(`${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`)
        .then((response) => response.json()) as {
          oobCodes: Array<{ email: string; oobCode: string; requestType: string }>;
        };
      expect(codesAfter.oobCodes.some(({ email: codeEmail, oobCode, requestType }) =>
        codeEmail === email && requestType === 'VERIFY_EMAIL' && !previousCodes.has(oobCode))).toBe(true);
      expect(store.verification()).toEqual({ pending: true, error: null });
      await expect(store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });

      releaseVerification();
      await sendResult;
      holdVerificationResult = false;
      expect(store.verification()).toEqual({ pending: false, error: null });

      rejectNextVerification = true;
      await expect(store.sendVerificationEmail()).rejects.toMatchObject({ code: 'outcome-unknown' });
      expect(store.verification()).toEqual({ pending: false, error: 'outcome-unknown' });
    } finally {
      releaseVerification();
      TestBed.resetTestingModule();
    }
  }, EMULATOR_READY_TIMEOUT_MS + 10_000);
});
