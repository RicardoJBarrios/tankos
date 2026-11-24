import { describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { firebaseUserToAuthnIdentity } from './firebase-user-to-authn-identity';

describe('firebaseUserToAuthnIdentity', () => {
  it('maps Firebase fields and trims provider values', () => {
    const identityParser = {
      parse: vi.fn((input) => input),
    };
    const user = {
      uid: 'firebase-uid',
      email: ' person@example.com ',
      displayName: ' Person ',
    } as User;

    expect(firebaseUserToAuthnIdentity(user, identityParser)).toEqual({
      id: 'firebase-uid',
      email: 'person@example.com',
      displayName: 'Person',
    });
    expect(identityParser.parse).toHaveBeenCalledWith({
      id: 'firebase-uid',
      email: 'person@example.com',
      displayName: 'Person',
    });
  });

  it('uses the email local part when Firebase has no display name', () => {
    const identityParser = {
      parse: vi.fn((input) => input),
    };
    const user = {
      uid: 'firebase-uid',
      email: 'person@example.com',
      displayName: null,
    } as User;

    expect(firebaseUserToAuthnIdentity(user, identityParser)).toMatchObject({
      displayName: 'person',
    });
  });

  it('keeps email absent and falls back to an identifier label', () => {
    const identityParser = {
      parse: vi.fn((input) => input),
    };
    const user = {
      uid: 'firebase-123456789',
      email: null,
      displayName: null,
    } as User;

    expect(firebaseUserToAuthnIdentity(user, identityParser)).toEqual({
      id: 'firebase-123456789',
      displayName: 'Account firebase',
    });
  });
});
