import { describe, expect, it, vi } from 'vitest';
import type { AuthnEmailPasswordCredentialChangePort } from '../ports/authn-email-password-credential-change.port';
import { AuthnEmailPasswordCredentialChangeUseCases } from './authn-email-password-credential-change.use-cases';

describe('AuthnEmailPasswordCredentialChangeUseCases', () => {
  it('parses and delegates password and email changes', async () => {
    const passwordInput = { currentPassword: 'old', newPassword: 'new' };
    const emailInput = { currentPassword: 'old', newEmail: 'new@example.com' };
    const passwordParser = { parse: vi.fn(() => passwordInput) };
    const emailParser = { parse: vi.fn(() => emailInput) };
    const port: AuthnEmailPasswordCredentialChangePort = {
      changePassword: vi.fn().mockResolvedValue(undefined),
      changeEmail: vi.fn().mockResolvedValue(undefined),
    };
    const cases = new AuthnEmailPasswordCredentialChangeUseCases(
      port,
      passwordParser,
      emailParser,
    );
    await cases.changePassword(passwordInput);
    await cases.changeEmail(emailInput);
    expect(passwordParser.parse).toHaveBeenCalledWith(passwordInput);
    expect(port.changePassword).toHaveBeenCalledWith(passwordInput);
    expect(emailParser.parse).toHaveBeenCalledWith(emailInput);
    expect(port.changeEmail).toHaveBeenCalledWith(emailInput);
  });
});
