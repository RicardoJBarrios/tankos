import { inject, InjectionToken, makeEnvironmentProviders, Service, type EnvironmentProviders } from '@angular/core';
import type { Auth } from 'firebase/auth';
import { AuthnEmailPasswordUseCases } from '../application/use-cases/authn-email-password.use-cases';
import { AuthnEmailPasswordCredentialsSchema } from '../application/ports/authn-email-password-credentials.schema';
import { AuthnEmailAddressSchema } from '../application/ports/authn-email-address.schema';
import { createFirebaseAuthnAdapter } from '../adapters/firebase/firebase-authn.adapter';
import type { AuthnSession } from '../application/ports/authn-session';
import { AuthnError } from '../domain/authn-error';
import { AuthnEmailPasswordCredentialChangeUseCases } from '../application/use-cases/authn-email-password-credential-change.use-cases';
import { AuthnEmailPasswordAccountDeletionUseCases } from '../application/use-cases/authn-email-password-account-deletion.use-cases';
import { AuthnPasswordChangeSchema } from '../application/ports/authn-password-change.schema';
import { AuthnEmailChangeSchema } from '../application/ports/authn-email-change.schema';
import { AuthnEmailPasswordAccountDeletionSchema } from '../application/ports/authn-account-deletion.schema';

/** Host-supplied lazy Auth getter, used only by the store's private runtime. */
export type AuthnAuthLoader = () => Promise<Auth>;

/** Internal runtime construction token; it is not part of the library API. */
const AUTHN_AUTH_LOADER = new InjectionToken<AuthnAuthLoader>('AUTHN_AUTH_LOADER');

/** Internal lazy construction bridge for the store. */
@Service()
export class AuthnSignInRuntime {
  private readonly loadAuth = inject(AUTHN_AUTH_LOADER);
  private adapterPromise?: ReturnType<typeof createFirebaseAuthnAdapter>;

  private adapter() {
    return (this.adapterPromise ??= this.loadAuth().then(createFirebaseAuthnAdapter));
  }

  /** Builds the provider adapter and use case only when sign-in is requested. */
  async createUseCases(): Promise<AuthnEmailPasswordUseCases> {
    const adapter = await this.adapter();
    return new AuthnEmailPasswordUseCases(
      adapter,
      AuthnEmailPasswordCredentialsSchema,
      AuthnEmailAddressSchema,
    );
  }

  /** Builds credential-change use cases through the private Firebase adapter. */
  async createCredentialChangeUseCases(): Promise<AuthnEmailPasswordCredentialChangeUseCases> {
    const adapter = await this.adapter();
    return new AuthnEmailPasswordCredentialChangeUseCases(
      adapter,
      AuthnPasswordChangeSchema,
      AuthnEmailChangeSchema,
    );
  }

  /** Builds account-deletion use cases through the private Firebase adapter. */
  async createAccountDeletionUseCases(): Promise<AuthnEmailPasswordAccountDeletionUseCases> {
    const adapter = await this.adapter();
    return new AuthnEmailPasswordAccountDeletionUseCases(
      adapter,
      AuthnEmailPasswordAccountDeletionSchema,
    );
  }

  /** Observes provider-neutral session updates; Firebase is loaded on demand. */
  observeSession(listener: (session: AuthnSession) => void): () => void {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void this.adapter().then(
      (adapter) => {
        if (cancelled) return;
        unsubscribe = adapter.observeSession(listener);
      },
      () => {
        if (!cancelled) listener({ status: 'error', error: new AuthnError('operation-failed') });
      },
    );
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }
}

/**
 * Configures the store's private lazy Firebase runtime.
 *
 * @param loadAuth Host-owned lazy getter for the Firebase Auth instance.
 * @returns Environment providers consumed internally by `AuthnStore`.
 */
export function provideAuthnRuntime(createLoader: () => AuthnAuthLoader): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: AUTHN_AUTH_LOADER, useFactory: createLoader },
  ]);
}
