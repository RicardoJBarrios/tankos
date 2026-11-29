import type {
  AuthnStore, AuthnSignInState, AuthnOperationState, AuthnSession, AuthnRuntime, AuthnErrorCode,
  provideAuthnRuntime, provideAuthnOperationTimeout,
} from '@tankos/authn';
import type { provideFirebaseAuthn, AuthnAuthLoader } from '@tankos/authn/firebase';
import type { AuthnSignInFormComponent, AuthnTranslationOverrides } from '@tankos/authn/ui';
import type { AuthnEmailAddressSchema } from '@tankos/authn/validation';

type Store = InstanceType<typeof AuthnStore>;
type Assert<T extends true> = T;
type Public = 'signInState' | 'verification' | 'signOutAction' | 'sessionRefresh'
  | 'credentialChangeState' | 'accountDeletionState' | 'recovery';

type HiddenFieldsStayPrivate = Assert<Extract<keyof Store, `_${string}` | 'accountAction'> extends never ? true : false>;
type PublicSelectorsRemainAvailable = Assert<Exclude<Public, keyof Store> extends never ? true : false>;

// Compile a structurally independent provider against the packaged declarations.
const neutralRuntime: AuthnRuntime = {
  createUseCases: async () => ({
    signInValidated: async (_credentials, assertCurrent) => { assertCurrent(); },
    requestPasswordReset: async () => undefined,
  }),
  createCredentialChangeUseCases: async () => ({
    changePassword: async () => undefined,
    changeEmail: async () => undefined,
  }),
  createAccountDeletionUseCases: async () => ({ deleteAccount: async () => undefined }),
  createEmailVerificationUseCases: async () => ({ sendVerificationEmail: async () => undefined }),
  signOut: async (assertCurrent) => { assertCurrent(); },
  refreshSession: async (_identityId, assertCurrent) => { assertCurrent(); },
  observeSession: () => () => undefined,
};

/** Compile-time checks for the packaged store's intended public surface. */
export type AuthnPublicApiContract = [
  HiddenFieldsStayPrivate,
  PublicSelectorsRemainAvailable,
  typeof provideFirebaseAuthn,
  typeof AuthnSignInFormComponent,
  typeof AuthnEmailAddressSchema,
  AuthnSignInState,
  AuthnOperationState,
  AuthnSession,
  AuthnRuntime,
  typeof neutralRuntime,
  typeof provideAuthnRuntime,
  typeof provideAuthnOperationTimeout,
  AuthnErrorCode,
  AuthnAuthLoader,
  AuthnTranslationOverrides,
];
