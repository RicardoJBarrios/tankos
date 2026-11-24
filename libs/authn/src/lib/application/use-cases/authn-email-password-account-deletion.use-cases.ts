import type { AuthnEmailPasswordAccountDeletion } from '../ports/authn-account-deletion.schema';
import type { AuthnEmailPasswordAccountDeletionPort } from '../ports/authn-email-password-account-deletion.port';

/** Runtime parser for account-deletion input. */
export interface AuthnEmailPasswordAccountDeletionParser {
  /**
   * Validates untrusted account-deletion input.
   * @param input Untrusted input.
   * @returns Validated account-deletion input.
   */
  parse(input: unknown): AuthnEmailPasswordAccountDeletion;
}

/** Coordinates validated email/password account deletion. */
export class AuthnEmailPasswordAccountDeletionUseCases {
  /**
   * Creates the account-deletion coordinator.
   * @param port Email/password account-deletion capability.
   * @param parser Runtime validator.
   */
  constructor(
    private readonly port: AuthnEmailPasswordAccountDeletionPort,
    private readonly parser: AuthnEmailPasswordAccountDeletionParser,
  ) {}

  /**
   * Validates input and deletes the current account.
   * @param input Untrusted input.
   * @returns A promise resolving after deletion.
   */
  deleteAccount(input: unknown): Promise<void> {
    return this.port.deleteAccount(this.parser.parse(input));
  }
}
