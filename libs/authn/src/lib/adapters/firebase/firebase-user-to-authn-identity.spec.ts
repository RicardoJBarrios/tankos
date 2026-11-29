import { describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { firebaseUserToAuthnIdentity } from './firebase-user-to-authn-identity';

describe('firebaseUserToAuthnIdentity', () => {
  it.each([
    {
      name: 'trims provider values',
      user: { uid: 'firebase-uid', email: ' person@example.com ', displayName: ' Person ' },
      identity: { id: 'firebase-uid', email: 'person@example.com', displayName: 'Person' },
    },
    {
      name: 'uses the email local part when the display name is missing',
      user: { uid: 'firebase-uid', email: 'person@example.com', displayName: null },
      identity: { id: 'firebase-uid', email: 'person@example.com', displayName: 'person' },
    },
    {
      name: 'uses the email local part when the display name is whitespace',
      user: { uid: 'firebase-uid', email: ' person@example.com ', displayName: '  ' },
      identity: { id: 'firebase-uid', email: 'person@example.com', displayName: 'person' },
    },
    {
      name: 'uses an identifier label when email and display name are missing',
      user: { uid: 'firebase-123456789', email: null, displayName: null },
      identity: { id: 'firebase-123456789', displayName: 'Account firebase' },
    },
    {
      name: 'treats whitespace-only email and display name as absent',
      user: { uid: 'firebase-123456789', email: '  ', displayName: '  ' },
      identity: { id: 'firebase-123456789', displayName: 'Account firebase' },
    },
  ])('$name', ({ user, identity }) => {
    const identityParser = { parse: vi.fn((input) => input) };

    expect(firebaseUserToAuthnIdentity(user as User, identityParser)).toEqual(identity);
    expect(identityParser.parse).toHaveBeenCalledExactlyOnceWith(identity);
  });

  it('propagates validation errors from the identity parser', () => {
    const error = new Error('invalid identity');
    const parser = { parse: vi.fn(() => { throw error; }) };
    const user = { uid: 'firebase-uid', email: null, displayName: null } as User;

    expect(() => firebaseUserToAuthnIdentity(user, parser)).toThrow(error);
    expect(parser.parse).toHaveBeenCalledOnce();
  });
});
