import { describe, expect, it } from 'vitest';
import { AuthnEmailAddressSchema } from './authn-email-address.schema';

describe('AuthnEmailAddressSchema', () => {
  it('accepts a valid email address', () => {
    expect(AuthnEmailAddressSchema.parse('person@example.com')).toBe(
      'person@example.com',
    );
  });

  it('rejects an invalid email address', () => {
    expect(() => AuthnEmailAddressSchema.parse('not-an-email')).toThrow();
  });
});
