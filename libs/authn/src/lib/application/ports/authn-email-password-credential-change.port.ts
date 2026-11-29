import type { AuthnOperationGuard } from './authn-operation-guard';
import type { AuthnEmailChange } from './authn-email-change.schema';
import type { AuthnPasswordChange } from './authn-password-change.schema';

/** Email/password capability for changing an authenticated account's credentials. */
export interface AuthnEmailPasswordCredentialChangePort {
  /**
   * Reauthenticates and updates the current account password.
    * @param input Validated current and new passwords.
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise that resolves after the password is updated.
   */
  changePassword(input: AuthnPasswordChange, assertCurrent?: AuthnOperationGuard): Promise<void>;

  /**
   * Reauthenticates and requests verification of a new account email.
    * @param input Validated current password and new email.
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise that resolves after the verification request.
   */
  changeEmail(input: AuthnEmailChange, assertCurrent?: AuthnOperationGuard): Promise<void>;
}
