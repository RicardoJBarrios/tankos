import { computed, inject, resource, signal, type ResourceStreamItem } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';
import { AuthnError } from '../domain/authn-error';
import { AUTHN_OPERATION_TIMEOUT_MS, AUTHN_RUNTIME } from './authn-runtime';
import { waitWithTimeout } from './wait-with-timeout';
import type { AuthnSession } from '../application/ports/authn-session';

/** Observable state for the current sign-in operation. */
export interface AuthnSignInState {
  /** Whether a sign-in request is currently running. */
  readonly pending: boolean;
  /** Provider-neutral error code from the most recent failed request. */
  readonly error: string | null;
}

/** Reactive status shared by account credential and deletion operations. */
export interface AuthnOperationState {
  /** Whether this operation is currently running. */
  readonly pending: boolean;
  /** Provider-neutral error code from its most recent failure. */
  readonly error: string | null;
}

type AccountOperationField = '_verificationResult' | '_signOutResult' | '_sessionRefreshResult' | '_credentialChange' | '_accountDeletion';

function isSharedAccountAction(field: AccountOperationField): boolean {
  return field === '_verificationResult' || field === '_signOutResult' || field === '_sessionRefreshResult';
}

function canPreserveUnknownOutcome(field: AccountOperationField): boolean {
  return field === '_accountDeletion' || field === '_credentialChange';
}

function initialAccountOperationState(
  field: AccountOperationField,
  version: number,
  startedAuthenticated: boolean,
  previousActionVersion: number,
) {
  const sharedAction = isSharedAccountAction(field);
  return {
    ...(sharedAction && previousActionVersion !== version ? {
      _verificationResult: { pending: false, error: null },
      _signOutResult: { pending: false, error: null },
      _sessionRefreshResult: { pending: false, error: null },
    } : {}),
    [field]: { pending: true, error: null },
    ...(sharedAction ? { _accountActionVersion: version } : {}),
    ...(field === '_credentialChange' ? { _credentialChangeVersion: version, _credentialChangeStartedAuthenticated: startedAuthenticated } : {}),
    ...(field === '_accountDeletion' ? { _accountDeletionVersion: version, _accountDeletionStartedAuthenticated: startedAuthenticated } : {}),
  };
}

function isVisibleInSession(
  error: string | null,
  version: number,
  currentVersion: number,
  startedAuthenticated: boolean,
  session: AuthnSession,
): boolean {
  return version === currentVersion ||
    (error === 'outcome-unknown' && startedAuthenticated &&
      currentVersion === version + 1 && session.status === 'anonymous');
}

function errorCode(cause: unknown): string {
  return cause instanceof AuthnError ? cause.code : 'operation-failed';
}

function assertSessionVersion(expected: number, current: number): void {
  if (current !== expected) throw new AuthnError('operation-failed');
}

function isExpectedTransition(
  startedInExpectedState: boolean,
  version: number,
  currentVersion: number,
  session: AuthnSession,
  expectedStatus: 'authenticated' | 'anonymous',
): boolean {
  return startedInExpectedState && currentVersion === version + 1 && session.status === expectedStatus;
}

function allowsSessionEndingOperation(field: AccountOperationField): boolean {
  return field === '_signOutResult' || field === '_accountDeletion';
}

function hasUnknownOutcomeOnSessionChange(field: AccountOperationField): boolean {
  return field === '_verificationResult' || field === '_credentialChange';
}

function assertCurrentOrUnknownOutcome(
  field: AccountOperationField,
  assertCurrent: () => void,
): void {
  try {
    assertCurrent();
  } catch (cause) {
    if (hasUnknownOutcomeOnSessionChange(field)) {
      throw new AuthnError('outcome-unknown');
    }
    throw cause;
  }
}

function assertCompletedOperation(
  field: AccountOperationField,
  sessionChanged: boolean,
  allowSessionChange: () => boolean,
  assertCurrent: () => void,
): void {
  if (allowsSessionEndingOperation(field)) {
    if (sessionChanged && !allowSessionChange()) assertCurrent();
    return;
  }
  // A completed provider mutation cannot be reported as definitely failed.
  assertCurrentOrUnknownOutcome(field, assertCurrent);
}

/**
 * The sole Angular-facing application API for authentication.
 *
 * Provider construction stays inside the library; consuming applications call
 * actions and observe signals rather than accessing use cases or ports.
 */
export const AuthnStore = signalStore(
  { providedIn: 'root' },
  withState({
    _pending: false,
    _error: null as string | null,
  }),
  withState({
    _signInErrorVersion: 0,
    _sessionObservationAttempt: 0,
    _credentialChange: { pending: false, error: null } as AuthnOperationState,
    _accountDeletion: { pending: false, error: null } as AuthnOperationState,
    _credentialChangeVersion: 0,
    _credentialChangeStartedAuthenticated: false,
    _accountDeletionVersion: 0,
    _accountDeletionStartedAuthenticated: false,
    _verificationResult: { pending: false, error: null } as AuthnOperationState,
    _signOutResult: { pending: false, error: null } as AuthnOperationState,
    _sessionRefreshResult: { pending: false, error: null } as AuthnOperationState,
    _accountActionVersion: 0,
    _recovery: { pending: false, error: null } as AuthnOperationState,
    _recoveryVersion: 0,
    _recoveryStartedAuthenticated: false,
  }),
  withComputed(({ _pending, _error, _signInErrorVersion, _sessionObservationAttempt, _credentialChange, _accountDeletion, _credentialChangeVersion, _credentialChangeStartedAuthenticated, _accountDeletionVersion, _accountDeletionStartedAuthenticated, _verificationResult, _signOutResult, _sessionRefreshResult, _accountActionVersion, _recovery, _recoveryVersion, _recoveryStartedAuthenticated }) => {
    const runtime = inject(AUTHN_RUNTIME);
    const sessionVersion = signal(0);
    let sessionKey = 'initializing';
    const sessionResource = resource({
      defaultValue: { status: 'initializing' } as AuthnSession,
      params: () => _sessionObservationAttempt(),
      stream: async ({ abortSignal }) => {
        const updates = signal<ResourceStreamItem<AuthnSession>>({ value: { status: 'initializing' } });
        const unsubscribe = runtime.observeSession((session) => {
          if (abortSignal.aborted) return;
          const key = session.status === 'authenticated' ? `authenticated:${session.identity.id}` : session.status;
          if (key !== sessionKey) {
            sessionKey = key;
            sessionVersion.update((version) => version + 1);
          }
          updates.set({ value: session });
        });
        if (abortSignal.aborted) unsubscribe();
        else abortSignal.addEventListener('abort', unsubscribe, { once: true });
        return updates.asReadonly();
      },
    });
    const session = computed<AuthnSession>(() =>
      sessionResource.hasValue()
        ? sessionResource.value()
        : { status: 'error', error: new AuthnError('operation-failed') },
    );
    const scopedOperationState = (result: AuthnOperationState, version: number, startedAuthenticated: boolean): AuthnOperationState => ({
      pending: result.pending,
      error: isVisibleInSession(result.error, version, sessionVersion(), startedAuthenticated, session()) ? result.error : null,
    });
    const accountActionState = (result: AuthnOperationState): AuthnOperationState => ({
      pending: result.pending,
      error: _accountActionVersion() === sessionVersion() ? result.error : null,
    });
    return {
      /** Current provider-neutral authentication session. */
      session,
      /** Changes whenever the observed session transitions between identities or states. */
      sessionVersion: sessionVersion.asReadonly(),
      /** Read-only operation state exposed to Angular consumers. */
      signInState: computed<AuthnSignInState>(() => ({ pending: _pending(), error: _signInErrorVersion() === sessionVersion() ? _error() : null })),
      /** Password recovery status, scoped to its initiating session and immediate anonymous transition. */
      recovery: computed(() => scopedOperationState(_recovery(), _recoveryVersion(), _recoveryStartedAuthenticated())),
      /** Verification request status for the active session. */
      verification: computed(() => accountActionState(_verificationResult())),
      /** Sign-out request status for the active session. */
      signOutAction: computed(() => accountActionState(_signOutResult())),
      /** Session refresh status for the active session. */
      sessionRefresh: computed(() => accountActionState(_sessionRefreshResult())),
      /** Reactive status of password and email changes. */
      credentialChangeState: computed(() => scopedOperationState(_credentialChange(), _credentialChangeVersion(), _credentialChangeStartedAuthenticated())),
      /** Reactive status of account deletion. */
      accountDeletionState: computed(() => scopedOperationState(_accountDeletion(), _accountDeletionVersion(), _accountDeletionStartedAuthenticated())),
      /** Authenticated identity from the observed session, or null. */
      identity: computed(() => {
        const current = session();
        return current.status === 'authenticated' ? current.identity : null;
      }),
    };
  }),
  withMethods((store) => {
    const runtime = inject(AUTHN_RUNTIME);
    const timeoutMs = inject(AUTHN_OPERATION_TIMEOUT_MS);
    let accountBusy = false;

    function hasBusyAuthOperation(): boolean {
      return accountBusy || store._pending();
    }

    function captureSessionScope() {
      const version = store.sessionVersion();
      const startedAuthenticated = store.session().status === 'authenticated';

      return {
        version,
        startedAuthenticated,
        assertCurrent(): void {
          assertSessionVersion(version, store.sessionVersion());
        },
        isVisible(error: string | null): boolean {
          return isVisibleInSession(
            error,
            version,
            store.sessionVersion(),
            startedAuthenticated,
            store.session(),
          );
        },
      };
    }

    function allowAnonymousTransition(): () => boolean {
      const version = store.sessionVersion();
      const wasAuthenticated = store.session().status === 'authenticated';
      return () => isExpectedTransition(wasAuthenticated, version, store.sessionVersion(), store.session(), 'anonymous');
    }

    async function accountOperation(
      field: AccountOperationField,
      action: (assertCurrent: () => void) => Promise<void>,
      allowSessionChange: () => boolean = () => false,
    ): Promise<void> {
      if (hasBusyAuthOperation()) throw new AuthnError('operation-failed');
      accountBusy = true;
      const sessionScope = captureSessionScope();
      const { version, startedAuthenticated } = sessionScope;
      const identity = store.identity();
      let providerGuard: (() => void) | undefined;
      let timedOut = false;
      const assertCurrent = () => {
        if (timedOut) throw new AuthnError('operation-failed');
        sessionScope.assertCurrent();
        providerGuard?.();
      };
      const preservesUnknown = canPreserveUnknownOutcome(field);
      const errorIsVisible = (error: string | null) =>
        sessionScope.isVisible(preservesUnknown ? error : null);
      patchState(store, initialAccountOperationState(field, version, startedAuthenticated, store._accountActionVersion()));
      const operation = (async () => {
        try {
          if (identity) providerGuard = runtime.captureSessionGuard?.(identity.id);
          await action(assertCurrent);
          assertCompletedOperation(field, store.sessionVersion() !== version, allowSessionChange, assertCurrent);
        } catch (cause) {
          const error = errorCode(cause);
          if (!timedOut && errorIsVisible(error)) {
            const result = { pending: true, error };
            patchState(store, { [field]: result });
          }
          throw cause;
        } finally {
          accountBusy = false;
          patchState(store, (state) => {
            const result = { pending: false, error: errorIsVisible(state[field].error) ? state[field].error : null };
            return { [field]: result };
          });
        }
      })();
      const result = await waitWithTimeout(operation, timeoutMs, () => { timedOut = true; });
      if (result.status === 'timed-out') {
        const error = field === '_sessionRefreshResult' ? 'operation-failed' : 'outcome-unknown';
        if (errorIsVisible(error)) patchState(store, { [field]: { pending: true, error } });
        throw new AuthnError(error);
      }
    }

    async function changeCredential(method: 'changePassword' | 'changeEmail', input: unknown): Promise<void> {
      await accountOperation('_credentialChange', async (assertCurrent) => {
        const cases = await runtime.createCredentialChangeUseCases();
        assertCurrent();
        await cases[method](input, assertCurrent);
      });
    }

    return {
      /**
       * Restarts a failed session observer; the provider remains the authority
       * for the resulting session.
       * @returns Whether a retry was started.
       */
      retrySessionObservation(): boolean {
        if (store.session().status !== 'error' || hasBusyAuthOperation()) return false;
        patchState(store, (state) => ({ _sessionObservationAttempt: state._sessionObservationAttempt + 1 }));
        return true;
      },
      /**
       * Reloads the current user and ID token, then observes the updated identity.
       * Does not expose the token or cancel requests already sent to the provider.
       */
      async refreshSession(): Promise<void> {
        await accountOperation('_sessionRefreshResult', async (assertCurrent) => {
          const identity = store.identity();
          if (!identity) throw new AuthnError('not-authenticated');
          await runtime.refreshSession(identity.id, assertCurrent);
          assertCurrent();
          patchState(store, (state) => ({ _sessionObservationAttempt: state._sessionObservationAttempt + 1 }));
        });
      },
      /**
       * Requests a password reset without revealing whether an account exists.
       * @param input Untrusted email address.
       */
      async requestPasswordReset(input: unknown): Promise<void> {
        if (store._recovery().pending) throw new AuthnError('operation-failed');
        const sessionScope = captureSessionScope();
        const { version, startedAuthenticated } = sessionScope;
        let timedOut = false;
        patchState(store, { _recoveryVersion: version, _recoveryStartedAuthenticated: startedAuthenticated, _recovery: { pending: true, error: null } });
        const operation = (async () => {
          try {
            const cases = await runtime.createUseCases();
            if (timedOut) throw new AuthnError('operation-failed');
            sessionScope.assertCurrent();
            await cases.requestPasswordReset(input);
            sessionScope.assertCurrent();
          } catch (cause) {
            const error = errorCode(cause);
            if (!timedOut && sessionScope.isVisible(error)) {
              patchState(store, { _recovery: { pending: true, error } });
            }
            throw cause;
          } finally {
            patchState(store, (state) => ({ _recovery: { ...state._recovery, pending: false } }));
          }
        })();
        const result = await waitWithTimeout(operation, timeoutMs, () => { timedOut = true; });
        if (result.status === 'timed-out') {
          if (sessionScope.isVisible(null)) {
            patchState(store, { _recovery: { pending: true, error: 'outcome-unknown' } });
          }
          throw new AuthnError('outcome-unknown');
        }
      },
      /** Sends or resends verification for the current email address. */
      async sendVerificationEmail(): Promise<void> {
        await accountOperation('_verificationResult', async (assertCurrent) => {
          const cases = await runtime.createEmailVerificationUseCases();
          assertCurrent();
          await cases.sendVerificationEmail();
        });
      },
      /** Ends the current session; its new state is observed from the provider. */
      async signOut(): Promise<void> {
        await accountOperation('_signOutResult', async (assertCurrent) => {
          await runtime.signOut(assertCurrent);
        }, allowAnonymousTransition());
      },
      async changePassword(input: unknown): Promise<void> {
        await changeCredential('changePassword', input);
      },
      async changeEmail(input: unknown): Promise<void> {
        await changeCredential('changeEmail', input);
      },
      async deleteAccount(input: unknown): Promise<void> {
        await accountOperation('_accountDeletion', async (assertCurrent) => {
          const cases = await runtime.createAccountDeletionUseCases();
          assertCurrent();
          await cases.deleteAccount(input, assertCurrent);
        }, allowAnonymousTransition());
      },
      /**
       * Starts a session using validated email/password credentials.
       *
       * @param input Untrusted form values.
       * @returns A promise that resolves when sign-in completes.
       */
      async signIn(input: unknown): Promise<void> {
        if (hasBusyAuthOperation()) throw new AuthnError('operation-failed');
        const version = store.sessionVersion();
        const wasAnonymous = store.session().status === 'anonymous';
        let timedOut = false;
        patchState(store, { _pending: true, _error: null });
        const operation = (async () => {
          try {
            const { AuthnEmailPasswordCredentialsSchema } = await import(
              '../application/ports/authn-email-password-credentials.schema'
            );
            const credentials = AuthnEmailPasswordCredentialsSchema.parse(input);
            const assertCurrent = () => {
              if (timedOut) throw new AuthnError('operation-failed');
              assertSessionVersion(version, store.sessionVersion());
            };
            if (runtime.signInValidated) {
              assertCurrent();
              await runtime.signInValidated(credentials, assertCurrent);
            } else {
              const useCases = await runtime.createUseCases();
              assertCurrent();
              await useCases.signInValidated(credentials, assertCurrent);
            }
            if (store.sessionVersion() !== version &&
                !isExpectedTransition(wasAnonymous, version, store.sessionVersion(), store.session(), 'authenticated')) {
              throw new AuthnError('operation-failed');
            }
          } catch (error) {
            if (!timedOut && store.sessionVersion() === version) {
              patchState(store, {
                _signInErrorVersion: version,
                _error: errorCode(error),
              });
            }
            throw error;
          } finally {
            patchState(store, { _pending: false });
          }
        })();
        const result = await waitWithTimeout(operation, timeoutMs, () => { timedOut = true; });
        if (result.status === 'timed-out') {
          if (store.sessionVersion() === version) {
            patchState(store, {
              _signInErrorVersion: version,
              _error: 'outcome-unknown',
            });
          }
          throw new AuthnError('outcome-unknown');
        }
      },
    };
  }),
);
