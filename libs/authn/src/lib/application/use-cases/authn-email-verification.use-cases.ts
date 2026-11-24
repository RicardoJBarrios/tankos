import type { AuthnEmailVerificationPort } from '../ports/authn-email-verification.port';

/**
 * Coordinates the request to send or resend an email verification message.
 */
export class AuthnEmailVerificationUseCases {
  /**
   * Creates the email verification use-case coordinator.
   *
   * @param port Capability for sending a verification message.
   */
  constructor(private readonly port: AuthnEmailVerificationPort) {}

  /**
   * Requests a verification message for the current identity.
   *
   * Repeating this operation resends the verification message.
   *
   * @returns A promise that resolves when the request completes.
   * @throws An authentication error when the request fails.
   */
  sendVerificationEmail(): Promise<void> {
    return this.port.sendVerificationEmail();
  }
}
