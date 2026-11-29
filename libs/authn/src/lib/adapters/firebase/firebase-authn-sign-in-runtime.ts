import { inject, InjectionToken, makeEnvironmentProviders, Service, type EnvironmentProviders } from '@angular/core';
import type { Auth } from 'firebase/auth';
import type { AuthnEmailPasswordUseCases } from '../../application/use-cases/authn-email-password.use-cases';
import type { createFirebaseAuthnAdapter } from './firebase-authn.adapter';
import type { AuthnSession } from '../../application/ports/authn-session';
import type { AuthnEmailPasswordCredentials } from '../../application/ports/authn-email-password-credentials.schema';
import { AuthnError, provideAuthnRuntime, type AuthnRuntime } from '@tankos/authn';
import type { AuthnEmailPasswordCredentialChangeUseCases } from '../../application/use-cases/authn-email-password-credential-change.use-cases';
import type { AuthnEmailPasswordAccountDeletionUseCases } from '../../application/use-cases/authn-email-password-account-deletion.use-cases';
import type { AuthnEmailVerificationUseCases } from '../../application/use-cases/authn-email-verification.use-cases';
import { observeLazy } from '../../store/observe-lazy';
import { retryableLazy } from '../../store/retryable-lazy';

/** Host-supplied lazy Auth getter, used only by the store's private runtime. */
export type AuthnAuthLoader = () => Promise<Auth>;

/** Internal runtime construction token; it is not part of the library API. */
const AUTHN_AUTH_LOADER = new InjectionToken<AuthnAuthLoader>('AUTHN_AUTH_LOADER');

/** Internal lazy construction bridge for the store. */
@Service()
export class AuthnSignInRuntime implements AuthnRuntime {
  private readonly loadAuth = inject(AUTHN_AUTH_LOADER);
  private resolvedAdapter?: Awaited<ReturnType<typeof createFirebaseAuthnAdapter>>;

  private readonly adapter = retryableLazy(() => Promise.all([
      Promise.resolve().then(() => this.loadAuth()),
      import('./firebase-authn.adapter'),
    ]).then(([auth, { createFirebaseAuthnAdapter }]) => createFirebaseAuthnAdapter(auth))
      .then((adapter) => {
        this.resolvedAdapter = adapter;
        return adapter;
      }));

  /** Builds the provider adapter and use case only when sign-in is requested. */
  async createUseCases(): Promise<AuthnEmailPasswordUseCases> {
    const adapter = await this.adapter();
    const [{ AuthnEmailPasswordUseCases }, { AuthnEmailPasswordCredentialsSchema }, { AuthnEmailAddressSchema }] = await Promise.all([
      import('../../application/use-cases/authn-email-password.use-cases'),
      import('../../application/ports/authn-email-password-credentials.schema'),
      import('../../application/ports/authn-email-address.schema'),
    ]);
    return new AuthnEmailPasswordUseCases(
      adapter,
      AuthnEmailPasswordCredentialsSchema,
      AuthnEmailAddressSchema,
    );
  }

  /**
   * Signs in with store-validated credentials after lazy provider initialization.
   * @param credentials Credentials already validated by the store.
   * @param assertCurrent Checks the session and operation before the request.
   */
  async signInValidated(credentials: AuthnEmailPasswordCredentials, assertCurrent: () => void): Promise<void> {
    const adapter = await this.adapter();
    assertCurrent();
    await adapter.signIn(credentials);
  }

  /** Builds credential-change use cases through the private Firebase adapter. */
  async createCredentialChangeUseCases(): Promise<AuthnEmailPasswordCredentialChangeUseCases> {
    const adapter = await this.adapter();
    const [{ AuthnEmailPasswordCredentialChangeUseCases }, { AuthnPasswordChangeSchema }, { AuthnEmailChangeSchema }] = await Promise.all([
      import('../../application/use-cases/authn-email-password-credential-change.use-cases'),
      import('../../application/ports/authn-password-change.schema'),
      import('../../application/ports/authn-email-change.schema'),
    ]);
    return new AuthnEmailPasswordCredentialChangeUseCases(
      adapter,
      AuthnPasswordChangeSchema,
      AuthnEmailChangeSchema,
    );
  }

  /** Builds account-deletion use cases through the private Firebase adapter. */
  async createAccountDeletionUseCases(): Promise<AuthnEmailPasswordAccountDeletionUseCases> {
    const adapter = await this.adapter();
    const [{ AuthnEmailPasswordAccountDeletionUseCases }, { AuthnEmailPasswordAccountDeletionSchema }] = await Promise.all([
      import('../../application/use-cases/authn-email-password-account-deletion.use-cases'),
      import('../../application/ports/authn-account-deletion.schema'),
    ]);
    return new AuthnEmailPasswordAccountDeletionUseCases(
      adapter,
      AuthnEmailPasswordAccountDeletionSchema,
    );
  }

  /** Builds email verification use cases through the private Firebase adapter. */
  async createEmailVerificationUseCases(): Promise<AuthnEmailVerificationUseCases> {
    const [adapter, { AuthnEmailVerificationUseCases }] = await Promise.all([
      this.adapter(),
      import('../../application/use-cases/authn-email-verification.use-cases'),
    ]);
    return new AuthnEmailVerificationUseCases(adapter);
  }

  /** Ends the provider session without manufacturing local session state. */
  async signOut(assertCurrent: () => void = () => undefined): Promise<void> {
    const adapter = await this.adapter();
    assertCurrent();
    await adapter.signOut();
  }

  /**
   * Reloads the current provider user and forces an ID token refresh.
   * @param identityId Identifier of the observed authenticated user.
   * @param assertCurrent Rejects if the observed session has changed.
   */
  async refreshSession(identityId: string, assertCurrent: () => void): Promise<void> {
    const adapter = await this.adapter();
    assertCurrent();
    await adapter.refreshSession(identityId, assertCurrent);
  }

  /**
   * Captures the adapter's observed user before asynchronous account work.
   * @param identityId Identifier of the observed identity.
   * @returns A guard against detected session changes.
   */
  captureSessionGuard(identityId: string): () => void {
    if (!this.resolvedAdapter) throw new AuthnError('operation-failed');
    return this.resolvedAdapter.captureSessionGuard(identityId);
  }

  /** Observes provider-neutral session updates; Firebase is loaded on demand. */
  observeSession(listener: (session: AuthnSession) => void): () => void {
    return observeLazy<AuthnSession>(() => this.adapter(), listener, () => ({
      status: 'error', error: new AuthnError('operation-failed'),
    }));
  }
}

/**
 * Configures the authentication store with its lazy Firebase runtime.
 *
 * @param createLoader Factory creating the host-owned lazy Firebase Auth getter.
 * @returns Environment providers consumed internally by `AuthnStore`.
 */
export function provideFirebaseAuthn(createLoader: () => AuthnAuthLoader): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: AUTHN_AUTH_LOADER, useFactory: createLoader },
    provideAuthnRuntime(() => inject(AuthnSignInRuntime)),
  ]);
}
