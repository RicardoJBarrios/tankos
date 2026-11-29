import type { AuthnEmailPasswordAccountDeletion } from '../ports/authn-account-deletion.schema';
import type { AuthnEmailPasswordAccountDeletionPort } from '../ports/authn-email-password-account-deletion.port';
import type { AuthnOperationGuard } from '../ports/authn-operation-guard';
import type { AuthnInputParser } from './authn-input-parser';

/** Runtime parser for account-deletion input. */
export type AuthnEmailPasswordAccountDeletionParser =
  AuthnInputParser<AuthnEmailPasswordAccountDeletion>;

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
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise resolving after deletion.
   */
  deleteAccount(input: unknown, assertCurrent?: AuthnOperationGuard): Promise<void> {
    const parsed = this.parser.parse(input);
    return assertCurrent ? this.port.deleteAccount(parsed, assertCurrent) : this.port.deleteAccount(parsed);
  }
}
