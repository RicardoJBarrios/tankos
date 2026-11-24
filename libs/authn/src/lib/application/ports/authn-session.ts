import type { AuthnIdentity } from '../../domain/authn-identity.schema';
import type { AuthnError } from '../../domain/authn-error';

/**
 * Provider-neutral session state exposed by the application port.
 */
export type AuthnSession =
  | {
      /** The authentication provider has not reported its initial state yet. */
      readonly status: 'initializing';
    }
  | {
      /** No identity is currently authenticated. */
      readonly status: 'anonymous';
    }
  | {
      /** An identity is currently authenticated. */
      readonly status: 'authenticated';
      /** The provider-neutral authenticated identity. */
      readonly identity: AuthnIdentity;
    }
  | {
      /** Session observation failed and can no longer report auth changes. */
      readonly status: 'error';
      /** Stable authentication error suitable for localized presentation. */
      readonly error: AuthnError;
    };
