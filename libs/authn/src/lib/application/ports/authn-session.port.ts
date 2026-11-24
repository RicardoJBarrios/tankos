import type { AuthnSession } from './authn-session';

/**
 * Port for observing and ending the current authentication session.
 */
export interface AuthnSessionPort {
  /**
   * Subscribes to session state changes.
   *
   * The listener must first receive `initializing` synchronously, followed by
   * `anonymous` or `authenticated` when the provider resolves its initial state.
   * If observation fails, the listener receives an `error` state.
   *
   * @param listener Receives the current session state and subsequent changes.
   * @returns A function that stops observation and releases its resources.
   */
  observeSession(listener: (session: AuthnSession) => void): () => void;

  /**
   * Ends the current session.
   *
   * @returns A promise that resolves when the provider has signed out.
   */
  signOut(): Promise<void>;
}
