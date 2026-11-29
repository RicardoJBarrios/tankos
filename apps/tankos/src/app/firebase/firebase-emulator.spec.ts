import { describe, expect, it } from 'vitest';
import { FIREBASE_EMULATOR, firebaseEmulatorUrl } from './firebase-emulator';

describe('Firebase emulator configuration', () => {
  it('shares the loopback host while preserving service ports and URLs', () => {
    expect(FIREBASE_EMULATOR).toEqual({
      host: '127.0.0.1',
      ports: {
        auth: 9099,
        firestore: 8080,
        storage: 9199,
      },
    });
    expect(firebaseEmulatorUrl(FIREBASE_EMULATOR.ports.auth)).toBe(
      'http://127.0.0.1:9099',
    );
    expect(firebaseEmulatorUrl(FIREBASE_EMULATOR.ports.firestore)).toBe(
      'http://127.0.0.1:8080',
    );
    expect(firebaseEmulatorUrl(FIREBASE_EMULATOR.ports.storage)).toBe(
      'http://127.0.0.1:9199',
    );
  });
});
