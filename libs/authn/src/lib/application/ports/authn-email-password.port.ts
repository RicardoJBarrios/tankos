import type { AuthnEmailPasswordCredentials } from './authn-email-password-credentials.schema';
import type { AuthnEmailAddress } from './authn-email-address.schema';

/**
 * Port for email/password account creation, sign-in, and password recovery.
 */
export interface AuthnEmailPasswordPort {
  /**
   * Creates an account with email and password.
   *
   * @param credentials Validated email/password credentials.
   * @returns A promise that resolves when account creation completes.
   */
  createAccount(credentials: AuthnEmailPasswordCredentials): Promise<void>;

  /**
   * Starts a session using email and password.
   *
   * @param credentials Validated email/password credentials.
   * @returns A promise that resolves when sign-in completes.
   */
  signIn(credentials: AuthnEmailPasswordCredentials): Promise<void>;

  /**
   * Requests a password reset email.
   *
   * @param email Validated account email address.
   * @returns A promise that resolves when the reset request completes.
   */
  requestPasswordReset(email: AuthnEmailAddress): Promise<void>;
}
