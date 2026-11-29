import { describe, expect, it } from 'vitest';
import { AuthnEmailChangeSchema } from './authn-email-change.schema';

describe('AuthnEmailChangeSchema', () => {
  it('accepts a non-empty current password and valid new email', () => {
    expect(
      AuthnEmailChangeSchema.safeParse({
        currentPassword: 'x',
        newEmail: 'new@example.com',
      }).success,
    ).toBe(true);
  });

  it.each(['', undefined, null])('rejects current password %s', (currentPassword) => {
    expect(
      AuthnEmailChangeSchema.safeParse({
        currentPassword,
        newEmail: 'new@example.com',
      }).success,
    ).toBe(false);
  });

  it('rejects an invalid new email', () => {
    expect(
      AuthnEmailChangeSchema.safeParse({
        currentPassword: 'x',
        newEmail: 'invalid-email',
      }).success,
    ).toBe(false);
  });
});
