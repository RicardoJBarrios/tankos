import { describe, expect, it, vi } from 'vitest';
import type { AuthnEmailPasswordAccountDeletionPort } from '../ports/authn-email-password-account-deletion.port';
import type { AuthnOperationGuard } from '../ports/authn-operation-guard';
import { AuthnEmailPasswordAccountDeletionUseCases } from './authn-email-password-account-deletion.use-cases';

describe('AuthnEmailPasswordAccountDeletionUseCases', () => {
  it('parses input and delegates deletion', async () => {
    const input = { currentPassword: 'secret' };
    const parsed = { currentPassword: 'validated' };
    const parser = { parse: vi.fn(() => parsed) };
    const port: AuthnEmailPasswordAccountDeletionPort = {
      deleteAccount: vi.fn().mockResolvedValue(undefined),
    };
    await new AuthnEmailPasswordAccountDeletionUseCases(port, parser).deleteAccount(input);
    expect(parser.parse).toHaveBeenCalledWith(input);
    expect(port.deleteAccount).toHaveBeenCalledWith(parsed);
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

  it('forwards the session guard with validated input to the provider', async () => {
    const input = { currentPassword: 'secret' };
    const port = { deleteAccount: vi.fn().mockResolvedValue(undefined) };
    const guard: AuthnOperationGuard = vi.fn();
    await new AuthnEmailPasswordAccountDeletionUseCases(port, { parse: () => input })
      .deleteAccount({}, guard);
    expect(port.deleteAccount).toHaveBeenCalledWith(input, guard);
  });

  it('propagates provider failures without retrying deletion', async () => {
    const error = new Error('provider failed');
    const port = { deleteAccount: vi.fn().mockRejectedValue(error) };
    const cases = new AuthnEmailPasswordAccountDeletionUseCases(port, { parse: () => ({ currentPassword: 'secret' }) });

    await expect(cases.deleteAccount({})).rejects.toBe(error);
    expect(port.deleteAccount).toHaveBeenCalledOnce();
  });
});
