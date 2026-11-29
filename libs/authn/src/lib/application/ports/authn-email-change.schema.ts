import { z } from 'zod/mini';
import { AuthnEmailAddressSchema } from './authn-email-address.schema';
import { AuthnCurrentPasswordSchema } from './authn-current-password.schema';

/** Runtime schema for requesting an authenticated account email change. */
export const AuthnEmailChangeSchema = z.object({
  /** Current password used to reauthenticate the account. */
  currentPassword: AuthnCurrentPasswordSchema,
  /** New email address to verify before the provider applies the change. */
  newEmail: AuthnEmailAddressSchema,
});

/** Email-change input inferred from its runtime schema. */
export type AuthnEmailChange = z.infer<typeof AuthnEmailChangeSchema>;
