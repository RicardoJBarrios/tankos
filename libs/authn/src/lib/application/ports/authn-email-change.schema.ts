import { z } from 'zod/mini';
import { AuthnEmailAddressSchema } from './authn-email-address.schema';

/** Runtime schema for requesting an authenticated account email change. */
export const AuthnEmailChangeSchema = z.object({
  /** Current password used to reauthenticate the account. */
  currentPassword: z.string().check(z.minLength(1)),
  /** New email address to verify before Firebase applies the change. */
  newEmail: AuthnEmailAddressSchema,
});

/** Email-change input inferred from its runtime schema. */
export type AuthnEmailChange = z.infer<typeof AuthnEmailChangeSchema>;
