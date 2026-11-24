import type { AuthnEmailPasswordAccountDeletion } from './authn-account-deletion.schema';

/** Email/password capability for deleting the currently authenticated account. */
export interface AuthnEmailPasswordAccountDeletionPort {
  /**
   * Reauthenticates with the current password and deletes the current account.
   * @param input Validated current password.
   * @returns A promise that resolves after deletion.
   */
  deleteAccount(input: AuthnEmailPasswordAccountDeletion): Promise<void>;
}
