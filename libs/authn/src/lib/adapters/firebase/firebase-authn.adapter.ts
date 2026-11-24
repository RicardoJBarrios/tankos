import type { Auth, User } from 'firebase/auth';
import type { AuthnEmailPasswordCredentials } from '../../application/ports/authn-email-password-credentials.schema';
import type { AuthnEmailPasswordPort } from '../../application/ports/authn-email-password.port';
import type { AuthnEmailAddress } from '../../application/ports/authn-email-address.schema';
import type { AuthnEmailVerificationPort } from '../../application/ports/authn-email-verification.port';
import type { AuthnSession } from '../../application/ports/authn-session';
import type { AuthnSessionPort } from '../../application/ports/authn-session.port';
import type { AuthnEmailPasswordCredentialChangePort } from '../../application/ports/authn-email-password-credential-change.port';
import type { AuthnPasswordChange } from '../../application/ports/authn-password-change.schema';
import type { AuthnEmailChange } from '../../application/ports/authn-email-change.schema';
import type { AuthnEmailPasswordAccountDeletion } from '../../application/ports/authn-account-deletion.schema';
import type { AuthnEmailPasswordAccountDeletionPort } from '../../application/ports/authn-email-password-account-deletion.port';
import { AuthnError } from '../../domain/authn-error';
import type { AuthnErrorCode } from '../../domain/authn-error';
import type { AuthnIdentityParser } from './firebase-user-to-authn-identity';
import { firebaseUserToAuthnIdentity } from './firebase-user-to-authn-identity';

/** Firebase Auth SDK functions required by the adapter. */
export type FirebaseAuthSdk = Pick<
  typeof import('firebase/auth'),
   | 'createUserWithEmailAndPassword'
   | 'deleteUser'
  | 'EmailAuthProvider'
  | 'onAuthStateChanged'
  | 'reauthenticateWithCredential'
  | 'sendEmailVerification'
  | 'sendPasswordResetEmail'
  | 'signInWithEmailAndPassword'
  | 'signOut'
  | 'updatePassword'
  | 'verifyBeforeUpdateEmail'
>;

type FirebaseAuthnOperation =
  | 'create-account'
  | 'email-verification'
  | 'credential-change'
  | 'account-deletion'
  | 'password-reset'
  | 'session-observation'
  | 'sign-in'
  | 'sign-out';

const FIREBASE_AUTH_ERROR_CODES: Record<
  FirebaseAuthnOperation,
  ReadonlyMap<string, AuthnErrorCode>
> = {
  'create-account': new Map([
    ['auth/email-already-in-use', 'email-already-in-use'],
    ['auth/weak-password', 'weak-password'],
    ['auth/network-request-failed', 'network-error'],
  ]),
  'email-verification': new Map([
    ['auth/missing-email', 'email-unavailable'],
    ['auth/network-request-failed', 'network-error'],
  ]),
  'credential-change': new Map([
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/invalid-login-credentials', 'invalid-credentials'],
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/user-mismatch', 'invalid-credentials'],
    ['auth/network-request-failed', 'network-error'],
    ['auth/weak-password', 'weak-password'],
    ['auth/requires-recent-login', 'requires-recent-login'],
    ['auth/email-already-in-use', 'email-already-in-use'],
    ['auth/credential-already-in-use', 'email-already-in-use'],
  ]),
  'account-deletion': new Map([
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/invalid-login-credentials', 'invalid-credentials'],
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/user-mismatch', 'invalid-credentials'],
    ['auth/network-request-failed', 'network-error'],
    ['auth/requires-recent-login', 'requires-recent-login'],
  ]),
  'password-reset': new Map([['auth/network-request-failed', 'network-error']]),
  'session-observation': new Map([
    ['auth/network-request-failed', 'network-error'],
  ]),
  'sign-in': new Map([
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/invalid-login-credentials', 'invalid-credentials'],
    ['auth/user-not-found', 'invalid-credentials'],
    ['auth/wrong-password', 'invalid-credentials'],
    ['auth/network-request-failed', 'network-error'],
  ]),
  'sign-out': new Map([['auth/network-request-failed', 'network-error']]),
};

function toAuthnError(
  error: unknown,
  operation: FirebaseAuthnOperation,
): AuthnError {
  const firebaseCode =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
      ? error.code
      : undefined;

  const code =
    (firebaseCode === undefined
      ? undefined
      : FIREBASE_AUTH_ERROR_CODES[operation].get(firebaseCode)) ??
    'operation-failed';

  return new AuthnError(code);
}

/**
 * Implements the email/password and session ports using Firebase Auth.
 */
export class FirebaseAuthnAdapter
  implements
    AuthnEmailPasswordPort,
    AuthnEmailPasswordCredentialChangePort,
    AuthnEmailPasswordAccountDeletionPort,
    AuthnEmailVerificationPort,
    AuthnSessionPort
{
  /**
   * Creates an adapter for an initialized Firebase Auth instance.
   *
   * @param auth Firebase Auth instance supplied by the host.
   * @param sdk Firebase Auth SDK functions.
   * @param identityParser Validates mapped Firebase user identities.
   */
  constructor(
    private readonly auth: Auth,
    private readonly sdk: FirebaseAuthSdk,
    private readonly identityParser?: AuthnIdentityParser,
  ) {}

  /**
   * Creates a Firebase account with email and password.
   *
   * @param credentials Validated email/password credentials.
   * @returns A promise that resolves when Firebase creates the account.
   */
  async createAccount(
    credentials: AuthnEmailPasswordCredentials,
  ): Promise<void> {
    try {
      await this.sdk.createUserWithEmailAndPassword(
        this.auth,
        credentials.email,
        credentials.password,
      );
    } catch (error) {
      throw toAuthnError(error, 'create-account');
    }
  }

  /**
   * Signs in to Firebase with email and password.
   *
   * @param credentials Validated email/password credentials.
   * @returns A promise that resolves when Firebase signs in the user.
   */
  async signIn(credentials: AuthnEmailPasswordCredentials): Promise<void> {
    try {
      await this.sdk.signInWithEmailAndPassword(
        this.auth,
        credentials.email,
        credentials.password,
      );
    } catch (error) {
      throw toAuthnError(error, 'sign-in');
    }
  }

  /**
   * Requests a password reset email from Firebase.
   *
   * @param email Validated account email address.
   * @returns A promise that resolves when Firebase accepts the request.
   */
  async requestPasswordReset(email: AuthnEmailAddress): Promise<void> {
    try {
      await this.sdk.sendPasswordResetEmail(this.auth, email);
    } catch (error) {
      throw toAuthnError(error, 'password-reset');
    }
  }

  /**
   * Reauthenticates the current email/password user before updating its password.
   * @param input Validated current and new passwords.
   * @returns A promise resolving after Firebase updates the password.
   */
  async changePassword(input: AuthnPasswordChange): Promise<void> {
    const user = this.auth.currentUser;
    if (!user) throw new AuthnError('not-authenticated');
    if (!user.email) throw new AuthnError('email-unavailable');
    try {
      const credential = this.sdk.EmailAuthProvider.credential(
        user.email,
        input.currentPassword,
      );
      await this.sdk.reauthenticateWithCredential(user, credential);
      await this.sdk.updatePassword(user, input.newPassword);
    } catch (error) {
      throw toAuthnError(error, 'credential-change');
    }
  }

  /**
   * Reauthenticates and requests Firebase to verify a new email before applying it.
   * @param input Validated current password and new email.
   * @returns A promise resolving after Firebase accepts the verification request.
   */
  async changeEmail(input: AuthnEmailChange): Promise<void> {
    const user = this.auth.currentUser;
    if (!user) throw new AuthnError('not-authenticated');
    if (!user.email) throw new AuthnError('email-unavailable');
    try {
      const credential = this.sdk.EmailAuthProvider.credential(
        user.email,
        input.currentPassword,
      );
      await this.sdk.reauthenticateWithCredential(user, credential);
      await this.sdk.verifyBeforeUpdateEmail(user, input.newEmail);
    } catch (error) {
      throw toAuthnError(error, 'credential-change');
    }
  }

  /**
   * Reauthenticates and deletes the current Firebase email/password account.
   * @param input Validated current password.
   * @returns A promise resolving after deletion.
   */
  async deleteAccount(input: AuthnEmailPasswordAccountDeletion): Promise<void> {
    const user = this.auth.currentUser;
    if (!user) throw new AuthnError('not-authenticated');
    if (!user.email) throw new AuthnError('email-unavailable');
    try {
      const credential = this.sdk.EmailAuthProvider.credential(
        user.email,
        input.currentPassword,
      );
      await this.sdk.reauthenticateWithCredential(user, credential);
      await this.sdk.deleteUser(user);
    } catch (error) {
      throw toAuthnError(error, 'account-deletion');
    }
  }

  /**
   * Sends or resends a verification email to the current Firebase user.
   *
   * @returns A promise that resolves when Firebase accepts the request.
   * @throws An `AuthnError` when no user is signed in or Firebase rejects it.
   */
  async sendVerificationEmail(): Promise<void> {
    const user = this.auth.currentUser;

    if (!user) {
      throw new AuthnError('not-authenticated');
    }

    if (!user.email) {
      throw new AuthnError('email-unavailable');
    }

    try {
      await this.sdk.sendEmailVerification(user);
    } catch (error) {
      throw toAuthnError(error, 'email-verification');
    }
  }

  /**
   * Observes Firebase's initial session restoration and later auth changes.
   *
   * @param listener Receives initialization and subsequent session states.
   * @returns A function that unsubscribes from Firebase auth state changes.
   */
  observeSession(listener: (session: AuthnSession) => void): () => void {
    listener({ status: 'initializing' });

    return this.sdk.onAuthStateChanged(
      this.auth,
      (user: User | null) => {
        let session: AuthnSession;

        try {
          session = user
            ? {
                status: 'authenticated',
                identity: firebaseUserToAuthnIdentity(
                  user,
                  this.identityParser,
                ),
              }
            : { status: 'anonymous' };
        } catch (error) {
          listener({
            status: 'error',
            error: toAuthnError(error, 'session-observation'),
          });
          return;
        }

        listener(session);
      },
      (error) =>
        listener({
          status: 'error',
          error: toAuthnError(error, 'session-observation'),
        }),
    );
  }

  /**
   * Signs out the current Firebase user.
   *
   * @returns A promise that resolves when Firebase signs out the user.
   */
  async signOut(): Promise<void> {
    try {
      await this.sdk.signOut(this.auth);
    } catch (error) {
      throw toAuthnError(error, 'sign-out');
    }
  }
}

/**
 * Creates the Firebase adapter while loading the Auth SDK on demand.
 *
 * @param auth Initialized Firebase Auth instance from the host application.
 * @returns The adapter as implementations of its application ports.
 */
export async function createFirebaseAuthnAdapter(
  auth: Auth,
): Promise<
  AuthnEmailPasswordPort &
  AuthnEmailPasswordCredentialChangePort &
    AuthnEmailPasswordAccountDeletionPort &
    AuthnEmailVerificationPort &
    AuthnSessionPort
> {
  const sdk = await import('firebase/auth');

  return new FirebaseAuthnAdapter(auth, sdk);
}
