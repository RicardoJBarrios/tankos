import { InjectionToken, makeEnvironmentProviders, type EnvironmentProviders } from '@angular/core';
import type { AuthnSession } from '../application/ports/authn-session';
import type { AuthnEmailPasswordUseCases } from '../application/use-cases/authn-email-password.use-cases';
import type { AuthnEmailPasswordCredentialChangeUseCases } from '../application/use-cases/authn-email-password-credential-change.use-cases';
import type { AuthnEmailPasswordAccountDeletionUseCases } from '../application/use-cases/authn-email-password-account-deletion.use-cases';
import type { AuthnEmailVerificationUseCases } from '../application/use-cases/authn-email-verification.use-cases';
import type { AuthnEmailPasswordCredentials } from '../application/ports/authn-email-password-credentials.schema';

/**
 * Provider-neutral operations required by the store.
 *
 * Implementations must validate untrusted operation inputs and translate provider
 * failures to `AuthnError`. They must check `assertCurrent` immediately before
 * performing session-bound side effects after any asynchronous preparation.
 */
export interface AuthnRuntime {
  /**
   * Constructs sign-in and recovery operations. The validated sign-in method
   * must check its guard immediately before initiating the provider request.
   */
  createUseCases(): Promise<Pick<AuthnEmailPasswordUseCases, 'signInValidated' | 'requestPasswordReset'>>;
  /**
   * Optionally signs in with credentials already validated by the store.
   * Implementations must invoke the guard after asynchronous preparation and
   * immediately before initiating the provider request.
   * @param credentials Credentials parsed by the store.
   * @param assertCurrent Rejects an expired operation or changed session.
   */
  signInValidated?(credentials: AuthnEmailPasswordCredentials, assertCurrent: () => void): Promise<void>;
  /** Constructs credential change operations. */
  createCredentialChangeUseCases(): Promise<Pick<AuthnEmailPasswordCredentialChangeUseCases, 'changePassword' | 'changeEmail'>>;
  /** Constructs account deletion operations. */
  createAccountDeletionUseCases(): Promise<Pick<AuthnEmailPasswordAccountDeletionUseCases, 'deleteAccount'>>;
  /** Constructs email verification operations. */
  createEmailVerificationUseCases(): Promise<Pick<AuthnEmailVerificationUseCases, 'sendVerificationEmail'>>;
  /** Ends the observed session, checking its validity before the request. */
  signOut(assertCurrent: () => void): Promise<void>;
  /** Refreshes the current session without exposing its token. */
  refreshSession(identityId: string, assertCurrent: () => void): Promise<void>;
  /** Subscribes to provider-neutral session updates. */
  observeSession(listener: (session: AuthnSession) => void): () => void;
  /**
   * Optionally captures provider-specific observed-session continuity before
   * asynchronous preparation. The returned guard must fail closed if lost.
   * @param identityId Identifier of the observed authenticated identity.
   * @returns A guard that throws if provider continuity is no longer valid.
   */
  captureSessionGuard?(identityId: string): () => void;
}

/** Internal injection point for the store's provider-neutral runtime. */
export const AUTHN_RUNTIME = new InjectionToken<AuthnRuntime>('AUTHN_RUNTIME');

/** Maximum time the caller waits for an account operation, in milliseconds. */
export const AUTHN_OPERATION_TIMEOUT_MS = new InjectionToken<number>('authn operation timeout', {
  providedIn: 'root',
  factory: () => 10_000,
});

/**
 * Overrides the default account operation wait limit.
 * @param timeoutMs Positive integer duration in milliseconds.
 * @returns Providers configuring the wait limit.
 */
export function provideAuthnOperationTimeout(timeoutMs: number): EnvironmentProviders {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
    throw new RangeError('timeoutMs must be a positive integer within the timer range');
  }
  return makeEnvironmentProviders([{ provide: AUTHN_OPERATION_TIMEOUT_MS, useValue: timeoutMs }]);
}

/**
 * Configures the store with a provider-neutral runtime created in an injection context.
 * @param createRuntime Factory for the host's authentication implementation.
 * @returns Providers for the authentication store.
 */
export function provideAuthnRuntime(createRuntime: () => AuthnRuntime): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: AUTHN_RUNTIME, useFactory: createRuntime }]);
}
