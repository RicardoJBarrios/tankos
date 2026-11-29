import { z } from 'zod/mini';
import { AuthnCurrentPasswordSchema } from './authn-current-password.schema';

/** Runtime schema for deleting an authenticated email/password account. */
export const AuthnEmailPasswordAccountDeletionSchema = z.object({
  /** Current password used to reauthenticate before deletion. */
  currentPassword: AuthnCurrentPasswordSchema,
});

/** Account-deletion input inferred from its runtime schema. */
export type AuthnEmailPasswordAccountDeletion = z.infer<
  typeof AuthnEmailPasswordAccountDeletionSchema
>;
