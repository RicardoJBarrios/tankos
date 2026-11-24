import { describe, expect, it, vi } from 'vitest';
import type { AuthnEmailVerificationPort } from '../ports/authn-email-verification.port';
import { AuthnEmailVerificationUseCases } from './authn-email-verification.use-cases';

describe('AuthnEmailVerificationUseCases', () => {
  it('delegates a verification email request to its port', async () => {
    const port: AuthnEmailVerificationPort = {
      sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
    };
    const useCases = new AuthnEmailVerificationUseCases(port);

    await useCases.sendVerificationEmail();

    expect(port.sendVerificationEmail).toHaveBeenCalledOnce();
  });

  it('propagates a port failure', async () => {
    const error = new Error('verification failed');
    const port: AuthnEmailVerificationPort = {
      sendVerificationEmail: vi.fn().mockRejectedValue(error),
    };
    const useCases = new AuthnEmailVerificationUseCases(port);

    await expect(useCases.sendVerificationEmail()).rejects.toBe(error);
  });
});
