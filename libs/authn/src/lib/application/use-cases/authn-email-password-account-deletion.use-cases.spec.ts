import { describe, expect, it, vi } from 'vitest';
import type { AuthnEmailPasswordAccountDeletion } from '../ports/authn-account-deletion.schema';
import type { AuthnEmailPasswordAccountDeletionPort } from '../ports/authn-email-password-account-deletion.port';
import { AuthnEmailPasswordAccountDeletionUseCases } from './authn-email-password-account-deletion.use-cases';

describe('AuthnEmailPasswordAccountDeletionUseCases', () => {
  it('parses input and delegates deletion', async () => {
    const input = { currentPassword: 'secret' };
    const parser = { parse: vi.fn(() => input) };
    const port: AuthnEmailPasswordAccountDeletionPort = {
      deleteAccount: vi.fn().mockResolvedValue(undefined),
    };
    await new AuthnEmailPasswordAccountDeletionUseCases(port, parser).deleteAccount(input);
    expect(parser.parse).toHaveBeenCalledWith(input);
    expect(port.deleteAccount).toHaveBeenCalledWith(input);
  });

  it('does not call the port when parsing fails', async () => {
    const port: AuthnEmailPasswordAccountDeletionPort = {
      deleteAccount: vi.fn(),
    };
    const parser = { parse: vi.fn(() => { throw new Error('invalid'); }) };
    expect(() =>
      new AuthnEmailPasswordAccountDeletionUseCases(port, parser).deleteAccount({}),
    ).toThrow('invalid');
    expect(port.deleteAccount).not.toHaveBeenCalled();
  });
});
