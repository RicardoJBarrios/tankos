import type { User } from 'firebase/auth';
import { z } from 'zod/mini';
import { AuthnIdentitySchema } from '../../domain/authn-identity.schema';
import type { AuthnIdentity } from '../../domain/authn-identity.schema';

const FirebaseUserIdentityInputSchema = z.object({
  uid: z.string(),
  email: z.nullable(z.string()),
  displayName: z.nullable(z.string()),
});

const FirebaseUserIdentityMappingSchema = z.pipe(
  FirebaseUserIdentityInputSchema,
  z.transform(({ uid, email, displayName }) => {
    const normalizedEmail = email?.trim() || undefined;

    return {
      id: uid,
      ...(normalizedEmail ? { email: normalizedEmail } : {}),
      displayName:
        displayName?.trim() ||
        normalizedEmail?.split('@')[0]?.trim() ||
        `Account ${uid.slice(0, 8)}`,
    };
  }),
);

/**
 * Runtime validator for provider-neutral identities.
 */
export interface AuthnIdentityParser {
  /**
   * Validates a mapped identity.
   *
   * @param input Mapped identity data.
   * @returns A validated provider-neutral identity.
   */
  parse(input: unknown): AuthnIdentity;
}

/**
 * Maps Firebase Auth user data to the provider-neutral identity contract.
 *
 * A missing display name falls back to the email's local part, or to a short
 * identifier label when Firebase supplies no email. No email is synthesized.
 *
 * @param user Firebase Auth user.
 * @returns A validated provider-neutral identity.
 * @throws ZodError when Firebase data does not satisfy the identity contract.
 */
export function firebaseUserToAuthnIdentity(
  user: User,
  identityParser: AuthnIdentityParser = AuthnIdentitySchema,
): AuthnIdentity {
  const mappedIdentity = FirebaseUserIdentityMappingSchema.parse(user);

  return identityParser.parse(mappedIdentity);
}
