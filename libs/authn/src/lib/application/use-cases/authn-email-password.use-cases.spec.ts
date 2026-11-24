import { describe, expect, it, vi } from 'vitest';
import type { AuthnEmailPasswordCredentials } from '../ports/authn-email-password-credentials.schema';
import type { AuthnEmailAddress } from '../ports/authn-email-address.schema';
import type { AuthnEmailPasswordPort } from '../ports/authn-email-password.port';
import type {
  AuthnEmailAddressParser,
  AuthnEmailPasswordCredentialsParser,
} from './authn-email-password.use-cases';
import { AuthnEmailPasswordUseCases } from './authn-email-password.use-cases';

describe('email/password authentication use cases', () => {
  function createDependencies() {
    const port: AuthnEmailPasswordPort = {
      createAccount: vi.fn().mockResolvedValue(undefined),
      signIn: vi.fn().mockResolvedValue(undefined),
      requestPasswordReset: vi.fn().mockResolvedValue(undefined),
    };
    const credentialsParser: AuthnEmailPasswordCredentialsParser = {
      parse: vi.fn((input) => input as AuthnEmailPasswordCredentials),
    };
    const emailAddressParser: AuthnEmailAddressParser = {
      parse: vi.fn((input) => input as AuthnEmailAddress),
    };

    return {
      port,
      credentialsParser,
      emailAddressParser,
      useCases: new AuthnEmailPasswordUseCases(
        port,
        credentialsParser,
        emailAddressParser,
      ),
    };
  }

  it('validates credentials before creating an account', async () => {
    const { port, credentialsParser, useCases } = createDependencies();
    const input = { email: 'person@example.com', password: 'secret' };
    const credentials = {
      email: 'normalized@example.com',
      password: 'secret',
    };
    vi.mocked(credentialsParser.parse).mockReturnValueOnce(credentials);

    await useCases.createAccount(input);

    expect(credentialsParser.parse).toHaveBeenCalledWith(input);
    expect(port.createAccount).toHaveBeenCalledWith(credentials);
  });

  it('does not call the port when account credentials are invalid', () => {
    const { port, credentialsParser, useCases } = createDependencies();
    vi.mocked(credentialsParser.parse).mockImplementationOnce(() => {
      throw new Error('invalid credentials');
    });

    expect(() => useCases.createAccount({})).toThrow('invalid credentials');
    expect(port.createAccount).not.toHaveBeenCalled();
  });

  it('validates credentials before signing in', async () => {
    const { port, credentialsParser, useCases } = createDependencies();
    const input = { email: 'person@example.com', password: 'secret' };
    const credentials = {
      email: 'normalized@example.com',
      password: 'secret',
    };
    vi.mocked(credentialsParser.parse).mockReturnValueOnce(credentials);

    await useCases.signIn(input);

    expect(credentialsParser.parse).toHaveBeenCalledWith(input);
    expect(port.signIn).toHaveBeenCalledWith(credentials);
  });

  it('does not call the port when sign-in credentials are invalid', () => {
    const { port, credentialsParser, useCases } = createDependencies();
    vi.mocked(credentialsParser.parse).mockImplementationOnce(() => {
      throw new Error('invalid credentials');
    });

    expect(() => useCases.signIn(null)).toThrow('invalid credentials');
    expect(port.signIn).not.toHaveBeenCalled();
  });

  it('validates the email before requesting a password reset', async () => {
    const { port, emailAddressParser, useCases } = createDependencies();
    const input = 'person@example.com';
    const email = 'normalized@example.com' as AuthnEmailAddress;
    vi.mocked(emailAddressParser.parse).mockReturnValueOnce(email);

    await useCases.requestPasswordReset(input);

    expect(emailAddressParser.parse).toHaveBeenCalledWith(input);
    expect(port.requestPasswordReset).toHaveBeenCalledWith(email);
  });

  it('does not call the port when the reset email is invalid', () => {
    const { port, emailAddressParser, useCases } = createDependencies();
    vi.mocked(emailAddressParser.parse).mockImplementationOnce(() => {
      throw new Error('invalid email');
    });

    expect(() => useCases.requestPasswordReset('invalid')).toThrow(
      'invalid email',
    );
    expect(port.requestPasswordReset).not.toHaveBeenCalled();
  });
});
