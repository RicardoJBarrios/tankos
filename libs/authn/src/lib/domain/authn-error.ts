/** Stable, provider-neutral error codes exposed by `authn`. */
export type AuthnErrorCode =
  | 'invalid-credentials'
  | 'email-already-in-use'
  | 'weak-password'
  | 'network-error'
  | 'outcome-unknown'
  | 'not-authenticated'
  | 'email-unavailable'
  | 'requires-recent-login'
  | 'operation-failed';

/**
 * Provider-neutral authentication error suitable for localized presentation.
 */
export class AuthnError extends Error {
  /** Stable provider-neutral code for localized error presentation. */
  readonly code: AuthnErrorCode;

  /**
   * Creates an authentication error with a stable code.
   *
   * @param code Provider-neutral code used to select localized messaging.
   */
  constructor(code: AuthnErrorCode) {
    super(code);
    this.name = 'AuthnError';
    this.code = code;
  }
}
