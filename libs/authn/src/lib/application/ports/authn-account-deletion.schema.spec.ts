import { describe, expect, it } from 'vitest';
import { AuthnEmailPasswordAccountDeletionSchema } from './authn-account-deletion.schema';

describe('AuthnEmailPasswordAccountDeletionSchema', () => {
  it('accepts a non-empty current password', () => {
    expect(
      AuthnEmailPasswordAccountDeletionSchema.safeParse({
        currentPassword: 'secret',
      }).success,
    ).toBe(true);
  });

  it.each(['', undefined, null])('rejects current password %s', (currentPassword) => {
    expect(
      AuthnEmailPasswordAccountDeletionSchema.safeParse({ currentPassword })
        .success,
    ).toBe(false);
  });
});
