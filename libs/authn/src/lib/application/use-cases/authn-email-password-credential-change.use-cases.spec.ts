import { describe, expect, it, vi } from 'vitest';
import type { AuthnEmailPasswordCredentialChangePort } from '../ports/authn-email-password-credential-change.port';
import type { AuthnOperationGuard } from '../ports/authn-operation-guard';
import { AuthnEmailPasswordCredentialChangeUseCases } from './authn-email-password-credential-change.use-cases';

describe('AuthnEmailPasswordCredentialChangeUseCases', () => {
  it('parses and delegates password and email changes', async () => {
    const passwordInput = { currentPassword: 'old', newPassword: 'new' };
    const emailInput = { currentPassword: 'old', newEmail: 'new@example.com' };
    const parsedPassword = { currentPassword: 'validated', newPassword: 'new' };
    const parsedEmail = { currentPassword: 'validated', newEmail: 'new@example.com' };
    const passwordParser = { parse: vi.fn(() => parsedPassword) };
    const emailParser = { parse: vi.fn(() => parsedEmail) };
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
    expect(port.changePassword).toHaveBeenCalledWith(parsedPassword);
    expect(emailParser.parse).toHaveBeenCalledWith(emailInput);
    expect(port.changeEmail).toHaveBeenCalledWith(parsedEmail);
  });

  it('forwards the session guard with validated input to each provider operation', async () => {
    const password = { currentPassword: 'old', newPassword: 'new' };
    const email = { currentPassword: 'old', newEmail: 'new@example.com' };
    const port = { changePassword: vi.fn(), changeEmail: vi.fn() };
    const cases = new AuthnEmailPasswordCredentialChangeUseCases(
      port, { parse: () => password }, { parse: () => email },
    );
    const guard: AuthnOperationGuard = vi.fn();
    await cases.changePassword({}, guard);
    await cases.changeEmail({}, guard);
    expect(port.changePassword).toHaveBeenCalledWith(password, guard);
    expect(port.changeEmail).toHaveBeenCalledWith(email, guard);
  });

  it.each(['changePassword', 'changeEmail'] as const)(
    'does not call either provider operation when %s validation fails',
    (operation) => {
      const error = new Error('invalid input');
      const port = { changePassword: vi.fn(), changeEmail: vi.fn() };
      const passwordParser = { parse: vi.fn(() => { throw error; }) };
      const emailParser = { parse: vi.fn(() => { throw error; }) };
      const cases = new AuthnEmailPasswordCredentialChangeUseCases(port, passwordParser, emailParser);

      expect(() => cases[operation]({})).toThrow(error);
      expect(port.changePassword).not.toHaveBeenCalled();
      expect(port.changeEmail).not.toHaveBeenCalled();
      expect(operation === 'changePassword' ? passwordParser.parse : emailParser.parse).toHaveBeenCalledWith({});
    },
  );

  it.each(['changePassword', 'changeEmail'] as const)(
    'propagates a %s provider failure without retrying',
    async (operation) => {
      const error = new Error('provider failed');
      const port = { changePassword: vi.fn(), changeEmail: vi.fn() };
      port[operation].mockRejectedValue(error);
      const cases = new AuthnEmailPasswordCredentialChangeUseCases(
        port,
        { parse: () => ({ currentPassword: 'old', newPassword: 'new' }) },
        { parse: () => ({ currentPassword: 'old', newEmail: 'new@example.com' }) },
      );

      await expect(cases[operation]({})).rejects.toBe(error);
      expect(port[operation]).toHaveBeenCalledOnce();
    },
  );
});
