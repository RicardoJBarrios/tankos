/**
 * Port for requesting verification of the current identity's email address.
 */
export interface AuthnEmailVerificationPort {
  /**
   * Sends or resends an email verification message for the current identity.
   *
   * @returns A promise that resolves when the provider accepts the request.
   * @throws An authentication error when no current identity exists or the
   * provider rejects the request.
   */
  sendVerificationEmail(): Promise<void>;
}
