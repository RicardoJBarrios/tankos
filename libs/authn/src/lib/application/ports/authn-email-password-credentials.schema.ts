import { z } from 'zod/mini';
import { AuthnEmailAddressSchema } from './authn-email-address.schema';

/** Runtime schema for credentials used by email/password authentication. */
export const AuthnEmailPasswordCredentialsSchema = z.object({
  /** Email address submitted to the identity provider. */
  email: AuthnEmailAddressSchema,
  /** Password submitted unchanged to the identity provider. */
  password: z.string().check(z.minLength(1)),
});

/** Email/password credential type inferred from its runtime schema. */
export type AuthnEmailPasswordCredentials = z.infer<
  typeof AuthnEmailPasswordCredentialsSchema
>;
