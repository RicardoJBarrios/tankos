import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  inMemoryPersistence,
  initializeAuth,
  signInWithEmailAndPassword,
  type Auth,
} from 'firebase/auth';
import type { AuthnSession } from '../../application/ports/authn-session';
import { createFirebaseAuthnAdapter } from './firebase-authn.adapter';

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

    if (app) {
      await deleteApp(app);
    }
  });

  it('creates an account, requests password reset, restores and ends sessions', async () => {
    const adapter = await createFirebaseAuthnAdapter(auth);
    const sessions = observeSessions((listener) =>
      adapter.observeSession(listener),
    );
    testCredentials = {
      email: `authn-${crypto.randomUUID()}@example.test`,
      password: 'Emulator-Test-Password-26!',
    };
    const { email, password } = testCredentials;

    try {
      expect((await sessions.next()).status).toBe('initializing');
      expect((await nextSessionWithStatus(sessions, 'anonymous')).status).toBe(
        'anonymous',
      );

      const createdSession = nextSessionWithStatus(sessions, 'authenticated');
      await adapter.createAccount({ email, password });
      const created = await createdSession;
      expect(created).toMatchObject({
        status: 'authenticated',
        identity: { email, displayName: expect.any(String) },
      });

      await adapter.sendVerificationEmail();
      await adapter.requestPasswordReset(email);
      const updatedPassword = 'Emulator-Test-Password-27!';
      await adapter.changePassword({
        currentPassword: password,
        newPassword: updatedPassword,
      });
      testCredentials.password = updatedPassword;
      await adapter.changeEmail({
        currentPassword: updatedPassword,
        newEmail: `authn-updated-${crypto.randomUUID()}@example.test`,
      });

      const signedOutSession = nextSessionWithStatus(sessions, 'anonymous');
      await adapter.signOut();
      expect((await signedOutSession).status).toBe('anonymous');

      const signedInSession = nextSessionWithStatus(sessions, 'authenticated');
      await adapter.signIn({ email, password: updatedPassword });
      expect((await signedInSession).status).toBe('authenticated');

      const deletedSession = nextSessionWithStatus(sessions, 'anonymous');
      await adapter.deleteAccount({ currentPassword: updatedPassword });
      expect((await deletedSession).status).toBe('anonymous');
    } finally {
      sessions.stop();
    }
  }, EMULATOR_READY_TIMEOUT_MS + 10_000);
});
