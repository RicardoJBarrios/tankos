import type { AuthnEmailPasswordCredentialChangePort } from '../ports/authn-email-password-credential-change.port';
import type { AuthnOperationGuard } from '../ports/authn-operation-guard';
import type { AuthnEmailChange } from '../ports/authn-email-change.schema';
import type { AuthnPasswordChange } from '../ports/authn-password-change.schema';
import type { AuthnInputParser } from './authn-input-parser';

/** Runtime parser for password-change input. */
export type AuthnPasswordChangeParser = AuthnInputParser<AuthnPasswordChange>;

/** Runtime parser for email-change input. */
export type AuthnEmailChangeParser = AuthnInputParser<AuthnEmailChange>;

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
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise that resolves after the operation.
   * @throws An error when validation or the change fails.
   */
  changePassword(input: unknown, assertCurrent?: AuthnOperationGuard): Promise<void> {
    const parsed = this.passwordParser.parse(input);
    return assertCurrent ? this.port.changePassword(parsed, assertCurrent) : this.port.changePassword(parsed);
  }

  /**
   * Validates and requests a verified account email change.
   * @param input Untrusted email-change input.
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise that resolves after the operation.
   * @throws An error when validation or the change request fails.
   */
  changeEmail(input: unknown, assertCurrent?: AuthnOperationGuard): Promise<void> {
    const parsed = this.emailParser.parse(input);
    return assertCurrent ? this.port.changeEmail(parsed, assertCurrent) : this.port.changeEmail(parsed);
  }
}
