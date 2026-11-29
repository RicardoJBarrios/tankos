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
import type { AuthnOperationGuard } from '../../application/ports/authn-operation-guard';
import { AuthnError } from '@tankos/authn';
import type { AuthnErrorCode } from '../../domain/authn-error';
import type { AuthnIdentityParser } from './firebase-user-to-authn-identity';
import { firebaseUserToAuthnIdentity } from './firebase-user-to-authn-identity';

/** Firebase Auth SDK functions required by the adapter. */
export type FirebaseAuthSdk = Pick<
  typeof import('firebase/auth'),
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
  | 'email-verification'
  | 'credential-change'
  | 'account-deletion'
  | 'password-reset'
  | 'session-observation'
  | 'sign-in'
  | 'sign-out';

const NETWORK_ERROR_CODE = [
  'auth/network-request-failed',
  'network-error',
] as const satisfies readonly [string, AuthnErrorCode];

const REAUTHENTICATION_ERROR_CODES: ReadonlyArray<readonly [string, AuthnErrorCode]> = [
  ['auth/invalid-credential', 'invalid-credentials'],
  ['auth/invalid-login-credentials', 'invalid-credentials'],
  ['auth/wrong-password', 'invalid-credentials'],
  ['auth/user-mismatch', 'invalid-credentials'],
  NETWORK_ERROR_CODE,
  ['auth/requires-recent-login', 'requires-recent-login'],
];

const FIREBASE_AUTH_ERROR_CODES: Record<
  FirebaseAuthnOperation,
  ReadonlyMap<string, AuthnErrorCode>
> = {
  'email-verification': new Map([
    ['auth/missing-email', 'email-unavailable'],
    ['auth/network-request-failed', 'outcome-unknown'],
  ]),
  'credential-change': new Map([
    ...REAUTHENTICATION_ERROR_CODES,
    ['auth/weak-password', 'weak-password'],
    ['auth/email-already-in-use', 'email-already-in-use'],
    ['auth/credential-already-in-use', 'email-already-in-use'],
  ]),
  'account-deletion': new Map(REAUTHENTICATION_ERROR_CODES),
  'password-reset': new Map([['auth/network-request-failed', 'outcome-unknown']]),
  'session-observation': new Map([NETWORK_ERROR_CODE]),
  'sign-in': new Map([
    ['auth/invalid-credential', 'invalid-credentials'],
    ['auth/invalid-login-credentials', 'invalid-credentials'],
    ['auth/user-not-found', 'invalid-credentials'],
    ['auth/wrong-password', 'invalid-credentials'],
    NETWORK_ERROR_CODE,
  ]),
  'sign-out': new Map([NETWORK_ERROR_CODE]),
};

function firebaseErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

function toAuthnError(error: unknown, operation: FirebaseAuthnOperation): AuthnError {
  const code = firebaseErrorCode(error);
  return new AuthnError((code === undefined ? undefined : FIREBASE_AUTH_ERROR_CODES[operation].get(code)) ?? 'operation-failed');
}

async function mutationWithUnknownNetworkOutcome(action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    if (firebaseErrorCode(error) === 'auth/network-request-failed') {
      throw new AuthnError('outcome-unknown');
    }
    throw error;
  }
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
  private observedSession: { user: User; id: string } | null = null;
  private observationGeneration = 0;
  private observedRevision = 0;

  private requireObservedUser(expectedId?: string): User {
    const observed = this.observedSession;
    if (!observed) throw new AuthnError('not-authenticated');
    const { user, id } = observed;
    if (this.auth.currentUser !== user || user.uid !== id ||
        (expectedId !== undefined && user.uid !== expectedId)) {
      throw new AuthnError('operation-failed');
    }
    return user;
  }

  private async reauthenticateAndMutate(
    currentPassword: string,
    operation: 'credential-change' | 'account-deletion',
    mutation: (user: User) => Promise<unknown>,
    assertCurrent?: AuthnOperationGuard,
  ): Promise<void> {
    const user = this.requireObservedUser();
    const guard = this.captureSessionGuard(user.uid);
    assertCurrent?.();
    if (!user.email) throw new AuthnError('email-unavailable');
    try {
      const credential = this.sdk.EmailAuthProvider.credential(user.email, currentPassword);
      await this.sdk.reauthenticateWithCredential(user, credential);
      assertCurrent?.();
      guard();
      if (this.requireObservedUser() !== user) throw new AuthnError('operation-failed');
      await mutationWithUnknownNetworkOutcome(() => mutation(user));
    } catch (error) {
      if (error instanceof AuthnError) throw error;
      throw toAuthnError(error, operation);
    }
  }

  /**
   * Captures the observed user and observer generation for a pending operation.
   * @param identityId Identifier displayed by the caller.
   * @returns A guard that rejects detected changes.
   */
  captureSessionGuard(identityId: string): () => void {
    const user = this.requireObservedUser(identityId);
    const generation = this.observationGeneration;
    const revision = this.observedRevision;
    return () => {
      if (generation !== this.observationGeneration ||
          revision !== this.observedRevision ||
          this.requireObservedUser(identityId) !== user) {
        throw new AuthnError('operation-failed');
      }
    };
  }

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
      // Provider errors for absent or disabled accounts must not distinguish
      // account existence in the UI. Server-side enumeration protection is
      // still required because an attacker can call the provider API directly.
      if (['auth/user-not-found', 'auth/user-disabled'].includes(firebaseErrorCode(error) ?? '')) return;
      throw toAuthnError(error, 'password-reset');
    }
  }

  /**
   * Reauthenticates the current email/password user before updating its password.
   * @param input Validated current and new passwords.
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise resolving after Firebase updates the password.
   */
  async changePassword(input: AuthnPasswordChange, assertCurrent?: AuthnOperationGuard): Promise<void> {
    await this.reauthenticateAndMutate(input.currentPassword, 'credential-change',
      (user) => this.sdk.updatePassword(user, input.newPassword), assertCurrent);
  }

  /**
   * Reauthenticates and requests Firebase to verify a new email before applying it.
   * @param input Validated current password and new email.
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise resolving after Firebase accepts the verification request.
   */
  async changeEmail(input: AuthnEmailChange, assertCurrent?: AuthnOperationGuard): Promise<void> {
    await this.reauthenticateAndMutate(input.currentPassword, 'credential-change',
      (user) => this.sdk.verifyBeforeUpdateEmail(user, input.newEmail), assertCurrent);
  }

  /**
   * Reauthenticates and deletes the current Firebase email/password account.
   * @param input Validated current password.
   * @param assertCurrent Optional guard invoked before the provider mutation.
   * @returns A promise resolving after deletion.
   */
  async deleteAccount(input: AuthnEmailPasswordAccountDeletion, assertCurrent?: AuthnOperationGuard): Promise<void> {
    await this.reauthenticateAndMutate(input.currentPassword, 'account-deletion',
      (user) => this.sdk.deleteUser(user), assertCurrent);
  }

  /**
   * Sends or resends a verification email to the current Firebase user.
   *
   * @returns A promise that resolves when Firebase accepts the request.
   * @throws An `AuthnError` when no user is signed in or Firebase rejects it.
   */
  async sendVerificationEmail(): Promise<void> {
    const user = this.requireObservedUser();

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
    const generation = ++this.observationGeneration;
    this.observedSession = null;
    listener({ status: 'initializing' });

    const reportError = (error: unknown) => {
      if (generation !== this.observationGeneration) return;
      this.observedSession = null;
      listener({
        status: 'error',
        error: toAuthnError(error, 'session-observation'),
      });
    };

    const unsubscribe = this.sdk.onAuthStateChanged(
      this.auth,
      (user: User | null) => {
        if (generation !== this.observationGeneration) return;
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
          reportError(error);
          return;
        }

        const observed = user && session.status === 'authenticated'
          ? { user, id: session.identity.id }
          : null;
        if (this.observedSession?.user !== user) ++this.observedRevision;
        this.observedSession = observed;
        listener(session);
      },
      reportError,
    );
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      if (generation === this.observationGeneration) {
        ++this.observationGeneration;
        this.observedSession = null;
      }
      unsubscribe();
    };
  }

  /**
   * Signs out the current Firebase user.
   *
   * @returns A promise that resolves when Firebase signs out the user.
   */
  async signOut(): Promise<void> {
    this.requireObservedUser();
    try {
      await this.sdk.signOut(this.auth);
    } catch (error) {
      throw toAuthnError(error, 'sign-out');
    }
  }

  /**
   * Reloads and refreshes the observed Firebase user without exposing its token.
   * @param identityId Identifier expected by the caller.
   * @param assertCurrent Rejects an observed session transition.
   */
  async refreshSession(identityId: string, assertCurrent: () => void): Promise<void> {
    assertCurrent();
    const user = this.requireObservedUser(identityId);
    const guard = this.captureSessionGuard(identityId);
    const check = () => {
      assertCurrent();
      guard();
      if (this.requireObservedUser(identityId) !== user) throw new AuthnError('operation-failed');
    };
    try {
      await user.reload();
      check();
      await user.getIdToken(true);
      check();
    } catch (cause) {
      if (cause instanceof AuthnError) throw cause;
      throw new AuthnError('operation-failed');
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
  & Pick<FirebaseAuthnAdapter, 'refreshSession' | 'captureSessionGuard'>
> {
  const sdk = await import('firebase/auth');

  return new FirebaseAuthnAdapter(auth, sdk);
}
