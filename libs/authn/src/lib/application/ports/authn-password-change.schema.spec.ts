import { describe, expect, it } from 'vitest';
import { AuthnPasswordChangeSchema } from './authn-password-change.schema';

describe('AuthnPasswordChangeSchema', () => {
  it('accepts non-empty current and new passwords without imposing policy', () => {
    expect(
      AuthnPasswordChangeSchema.safeParse({
        currentPassword: 'x',
        newPassword: 'y',
      }).success,
    ).toBe(true);
  });

  it('rejects empty current or new passwords', () => {
    expect(
      AuthnPasswordChangeSchema.safeParse({
        currentPassword: '',
        newPassword: 'y',
      }).success,
    ).toBe(false);
    expect(
      AuthnPasswordChangeSchema.safeParse({
        currentPassword: 'x',
        newPassword: '',
      }).success,
    ).toBe(false);
  });
});
