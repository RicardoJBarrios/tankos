import type { AuthnOperationGuard } from './authn-operation-guard';
import type { AuthnEmailPasswordAccountDeletion } from './authn-account-deletion.schema';

/** Email/password capability for deleting the currently authenticated account. */
export interface AuthnEmailPasswordAccountDeletionPort {
  /**
   * Reauthenticates with the current password and deletes the current account.
    * @param input Validated current password.
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise that resolves after deletion.
   */
  deleteAccount(input: AuthnEmailPasswordAccountDeletion, assertCurrent?: AuthnOperationGuard): Promise<void>;
}
