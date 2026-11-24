import { describe, expect, it } from 'vitest';
import { AuthnEmailPasswordCredentialsSchema } from './authn-email-password-credentials.schema';

describe('AuthnEmailPasswordCredentialsSchema', () => {
  it('accepts an email and a non-empty password without imposing password policy', () => {
    expect(
      AuthnEmailPasswordCredentialsSchema.safeParse({
        email: 'person@example.com',
        password: 'x',
      }).success,
    ).toBe(true);
  });

  it('rejects invalid email addresses and empty passwords', () => {
    expect(
      AuthnEmailPasswordCredentialsSchema.safeParse({
        email: 'not-an-email',
        password: 'x',
      }).success,
    ).toBe(false);
    expect(
      AuthnEmailPasswordCredentialsSchema.safeParse({
        email: 'person@example.com',
        password: '',
      }).success,
    ).toBe(false);
  });
});
