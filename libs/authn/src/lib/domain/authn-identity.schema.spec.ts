import { describe, expect, it } from 'vitest';
import { AuthnIdentitySchema } from './authn-identity.schema';

describe('AuthnIdentitySchema', () => {
  it('accepts an identity without an email', () => {
    expect(
      AuthnIdentitySchema.parse({
        id: 'opaque-id',
        displayName: 'Guest account',
      }),
    ).toEqual({ id: 'opaque-id', displayName: 'Guest account' });
  });

  it('rejects missing identifiers and display names', () => {
    expect(
      AuthnIdentitySchema.safeParse({ id: '', displayName: 'Name' }).success,
    ).toBe(false);
    expect(
      AuthnIdentitySchema.safeParse({ id: 'opaque-id', displayName: '' })
        .success,
    ).toBe(false);
  });
});
