import { z } from 'zod/mini';
import { AuthnCurrentPasswordSchema } from './authn-current-password.schema';

/** Runtime schema for changing an authenticated account's password. */
export const AuthnPasswordChangeSchema = z.object({
  /** Current password used to reauthenticate the account. */
  currentPassword: AuthnCurrentPasswordSchema,
  /** New password passed to the identity provider for policy enforcement. */
  newPassword: z.string().check(z.minLength(1)),
});

/** Password-change input inferred from its runtime schema. */
export type AuthnPasswordChange = z.infer<typeof AuthnPasswordChangeSchema>;
