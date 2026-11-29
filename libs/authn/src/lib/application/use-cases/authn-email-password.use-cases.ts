import type { AuthnEmailPasswordCredentials } from '../ports/authn-email-password-credentials.schema';
import type { AuthnEmailAddress } from '../ports/authn-email-address.schema';
import type { AuthnEmailPasswordPort } from '../ports/authn-email-password.port';
import type { AuthnInputParser } from './authn-input-parser';

/** Runtime parser for an email address used by authentication requests. */
export type AuthnEmailAddressParser = AuthnInputParser<AuthnEmailAddress>;

/** Runtime parser for email/password credentials. */
export type AuthnEmailPasswordCredentialsParser =
  AuthnInputParser<AuthnEmailPasswordCredentials>;

/**
 * Coordinates email/password sign-in and password recovery.
 *
 * The port and credential parser are explicit dependencies so application
 * behavior can be tested without invoking a provider or a concrete schema.
 */
export class AuthnEmailPasswordUseCases {
  /**
   * Creates the email/password use-case coordinator.
   *
   * @param port Email/password authentication capability.
   * @param credentialsParser Runtime credential validator.
   * @param emailAddressParser Runtime email-address validator.
   */
  constructor(
    private readonly port: AuthnEmailPasswordPort,
    private readonly credentialsParser: AuthnEmailPasswordCredentialsParser,
    private readonly emailAddressParser: AuthnEmailAddressParser,
  ) {}

  /**
   * Starts a session after validating credentials.
   *
   * @param input Untrusted credential input.
   * @returns A promise that resolves when sign-in completes.
   * @throws An error when validation or sign-in fails.
   */
  signIn(input: unknown): Promise<void> {
    return this.port.signIn(this.credentialsParser.parse(input));
  }

  /**
   * Signs in with credentials validated by the calling boundary.
   * @param credentials Credentials already parsed by the caller.
   * @param assertCurrent Guard checked immediately before the provider call.
   * @returns A promise that resolves when sign-in completes.
   */
  signInValidated(credentials: AuthnEmailPasswordCredentials, assertCurrent: () => void): Promise<void> {
    assertCurrent();
    return this.port.signIn(credentials);
  }

  /**
   * Requests a password reset after validating the email address.
   *
   * @param input Untrusted email input.
   * @returns A promise that resolves when the reset request completes.
   * @throws An error when validation or the reset request fails.
   */
  requestPasswordReset(input: unknown): Promise<void> {
    return this.port.requestPasswordReset(this.emailAddressParser.parse(input));
  }
}
