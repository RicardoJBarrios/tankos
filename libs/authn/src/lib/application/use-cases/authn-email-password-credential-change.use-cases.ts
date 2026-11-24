import type { AuthnEmailPasswordCredentialChangePort } from '../ports/authn-email-password-credential-change.port';
import type { AuthnEmailChange } from '../ports/authn-email-change.schema';
import type { AuthnPasswordChange } from '../ports/authn-password-change.schema';

/** Runtime parser for password-change input. */
export interface AuthnPasswordChangeParser {
  /**
   * Validates and returns password-change input.
   *
   * @param input Untrusted password-change input.
   * @returns Validated password-change input.
   */
  parse(input: unknown): AuthnPasswordChange;
}

/** Runtime parser for email-change input. */
export interface AuthnEmailChangeParser {
  /**
   * Validates and returns email-change input.
   *
   * @param input Untrusted email-change input.
   * @returns Validated email-change input.
   */
  parse(input: unknown): AuthnEmailChange;
}

/** Coordinates validated password and email changes without provider coupling. */
export class AuthnEmailPasswordCredentialChangeUseCases {
  /**
   * Creates the credential-change coordinator.
   * @param port Provider-neutral credential-change capability.
   * @param passwordParser Runtime validator for password changes.
   * @param emailParser Runtime validator for email changes.
   */
  constructor(
    private readonly port: AuthnEmailPasswordCredentialChangePort,
    private readonly passwordParser: AuthnPasswordChangeParser,
    private readonly emailParser: AuthnEmailChangeParser,
  ) {}

  /**
   * Validates and changes the current account password.
   * @param input Untrusted password-change input.
   * @returns A promise that resolves after the operation.
   * @throws An error when validation or the change fails.
   */
  changePassword(input: unknown): Promise<void> {
    return this.port.changePassword(this.passwordParser.parse(input));
  }

  /**
   * Validates and requests a verified account email change.
   * @param input Untrusted email-change input.
   * @returns A promise that resolves after the operation.
   * @throws An error when validation or the change request fails.
   */
  changeEmail(input: unknown): Promise<void> {
    return this.port.changeEmail(this.emailParser.parse(input));
  }
}
