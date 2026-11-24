import { z } from 'zod/mini';

/** Runtime schema for a valid email address used by authentication requests. */
export const AuthnEmailAddressSchema = z.email();

/** Email address type inferred from its runtime schema. */
export type AuthnEmailAddress = z.infer<typeof AuthnEmailAddressSchema>;
