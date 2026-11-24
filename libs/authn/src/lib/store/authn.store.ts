import { computed, type EnvironmentProviders } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
  withHooks,
} from '@ngrx/signals';
import { AuthnEmailPasswordCredentialsSchema } from '../application/ports/authn-email-password-credentials.schema';
import { AuthnError } from '../domain/authn-error';
import {
  AuthnSignInRuntime,
  provideAuthnRuntime,
} from './authn-sign-in-runtime';
import { inject } from '@angular/core';
import type { Auth } from 'firebase/auth';
import type { AuthnSession } from '../application/ports/authn-session';

/** Observable state for the current sign-in operation. */
export interface AuthnSignInState {
  /** Whether a sign-in request is currently running. */
  readonly pending: boolean;
  /** Provider-neutral error code from the most recent failed request. */
  readonly error: string | null;
  /** Current provider-neutral authentication session. */
  readonly session: AuthnSession;
}

/** Reactive status shared by account credential and deletion operations. */
export interface AuthnOperationState {
  /** Whether this operation is currently running. */
  readonly pending: boolean;
  /** Provider-neutral error code from its most recent failure. */
  readonly error: string | null;
}

/**
 * The sole Angular-facing application API for authentication.
 *
 * Provider construction stays inside the library; consuming applications call
 * actions and observe signals rather than accessing use cases or ports.
 */
const AuthnStoreBase = signalStore(
  { providedIn: 'root' },
  withState<AuthnSignInState>({
    pending: false,
    error: null,
    session: { status: 'initializing' },
  }),
  withState({
    credentialChange: { pending: false, error: null } as AuthnOperationState,
    accountDeletion: { pending: false, error: null } as AuthnOperationState,
  }),
  withComputed(({ pending, error, session, credentialChange, accountDeletion }) => ({
    /** Read-only operation state exposed to Angular consumers. */
    signInState: computed(() => ({ pending: pending(), error: error() })),
    /** Reactive status of password and email changes. */
    credentialChangeState: computed(() => credentialChange()),
    /** Reactive status of account deletion. */
    accountDeletionState: computed(() => accountDeletion()),
    /** Authenticated identity from the observed session, or null. */
    identity: computed(() => {
      const current = session();
      return current.status === 'authenticated' ? current.identity : null;
    }),
  })),
  withMethods((store) => {
    const runtime = inject(AuthnSignInRuntime);

    return {
      async changePassword(input: unknown): Promise<void> {
        if (store.credentialChange().pending) return;
        patchState(store, { credentialChange: { pending: true, error: null } });
        try {
          const cases = await runtime.createCredentialChangeUseCases();
          await cases.changePassword(input);
        } catch (cause) {
          patchState(store, { credentialChange: { pending: false, error: cause instanceof AuthnError ? cause.code : 'operation-failed' } });
          throw cause;
        } finally {
          patchState(store, (state) => ({ credentialChange: { ...state.credentialChange, pending: false } }));
        }
      },
      async changeEmail(input: unknown): Promise<void> {
        if (store.credentialChange().pending) return;
        patchState(store, { credentialChange: { pending: true, error: null } });
        try {
          const cases = await runtime.createCredentialChangeUseCases();
          await cases.changeEmail(input);
        } catch (cause) {
          patchState(store, { credentialChange: { pending: false, error: cause instanceof AuthnError ? cause.code : 'operation-failed' } });
          throw cause;
        } finally {
          patchState(store, (state) => ({ credentialChange: { ...state.credentialChange, pending: false } }));
        }
      },
      async deleteAccount(input: unknown): Promise<void> {
        if (store.accountDeletion().pending) return;
        patchState(store, { accountDeletion: { pending: true, error: null } });
        try {
          const cases = await runtime.createAccountDeletionUseCases();
          await cases.deleteAccount(input);
        } catch (cause) {
          patchState(store, { accountDeletion: { pending: false, error: cause instanceof AuthnError ? cause.code : 'operation-failed' } });
          throw cause;
        } finally {
          patchState(store, (state) => ({ accountDeletion: { ...state.accountDeletion, pending: false } }));
        }
      },
      /**
       * Starts a session using validated email/password credentials.
       *
       * @param input Untrusted form values.
       * @returns A promise that resolves when sign-in completes.
       */
      async signIn(input: unknown): Promise<void> {
        if (store.pending()) return;
        patchState(store, { pending: true, error: null });
        try {
          const credentials = AuthnEmailPasswordCredentialsSchema.parse(input);
          const useCases = await runtime.createUseCases();
          await useCases.signIn(credentials);
        } catch (error) {
          patchState(store, {
            error:
              error instanceof AuthnError ? error.code : 'operation-failed',
          });
          throw error;
        } finally {
          patchState(store, { pending: false });
        }
      },
    };
  }),
  withHooks((store) => {
    const runtime = inject(AuthnSignInRuntime);
    let stopObserving: (() => void) | undefined;
    return {
      onInit() {
        stopObserving = runtime.observeSession((session) => patchState(store, { session }));
      },
      onDestroy() {
        stopObserving?.();
      },
    };
  }),
);

/**
 * NgRx SignalStore for the authentication feature.
 *
 * @remarks
 * Runtime setup is attached to the store token so applications need no
 * second public authentication-provider API.
 */
export const AuthnStore = Object.assign(AuthnStoreBase, {
  /**
   * Configures the store's lazy authentication runtime at application bootstrap.
   *
   * @param createLoader Creates the host-owned lazy Firebase Auth loader.
   * @returns Providers required by `AuthnStore`.
   */
  provideRuntime(
    createLoader: () => () => Promise<Auth>,
  ): EnvironmentProviders {
    return provideAuthnRuntime(createLoader);
  },
});
