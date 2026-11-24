import type { AuthnEmailPasswordCredentials } from '../ports/authn-email-password-credentials.schema';
import type { AuthnEmailAddress } from '../ports/authn-email-address.schema';
import type { AuthnEmailPasswordPort } from '../ports/authn-email-password.port';

/**
 * Runtime parser for an email address used by authentication requests.
 */
export interface AuthnEmailAddressParser {
  /**
   * Validates and returns an email address.
   *
   * @param input Untrusted email input.
   * @returns A validated email address.
   * @throws An error when the input is invalid.
   */
  parse(input: unknown): AuthnEmailAddress;
}

/**
 * Runtime credential parser required by the email/password use cases.
 */
export interface AuthnEmailPasswordCredentialsParser {
  /**
   * Validates and returns email/password credentials.
   *
   * @param input Untrusted credential input.
   * @returns Validated credentials.
   * @throws An error when the input is invalid.
   */
  parse(input: unknown): AuthnEmailPasswordCredentials;
}

/**
 * Coordinates email/password account creation, sign-in, and password recovery.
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
   * Creates an account after validating its credentials.
   *
   * @param input Untrusted credential input.
   * @returns A promise that resolves when account creation completes.
   * @throws An error when validation or account creation fails.
   */
  createAccount(input: unknown): Promise<void> {
    return this.port.createAccount(this.credentialsParser.parse(input));
  }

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
