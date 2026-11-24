import { z } from 'zod/mini';

/** Runtime schema for the provider-neutral authenticated identity. */
export const AuthnIdentitySchema = z.object({
  /** Stable, opaque identifier assigned by the identity adapter. */
  id: z.string().check(z.minLength(1)),
  /** Optional email address; some identity providers do not supply one. */
  email: z.optional(z.email()),
  /** Display name normalized by the identity adapter. */
  displayName: z.string().check(z.minLength(1)),
});

/** TypeScript identity type inferred from {@link AuthnIdentitySchema}. */
export type AuthnIdentity = z.infer<typeof AuthnIdentitySchema>;
