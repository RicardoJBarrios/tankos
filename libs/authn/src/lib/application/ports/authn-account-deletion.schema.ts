import { z } from 'zod/mini';

/** Runtime schema for deleting an authenticated email/password account. */
export const AuthnEmailPasswordAccountDeletionSchema = z.object({
  /** Current password used to reauthenticate before deletion. */
  currentPassword: z.string().check(z.minLength(1)),
});

/** Account-deletion input inferred from its runtime schema. */
export type AuthnEmailPasswordAccountDeletion = z.infer<
  typeof AuthnEmailPasswordAccountDeletionSchema
>;
