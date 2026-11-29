/**
 * Local Firebase Emulator Suite endpoint configuration.
 */
export const FIREBASE_EMULATOR = {
  host: '127.0.0.1',
  ports: {
    auth: 9099,
    firestore: 8080,
    storage: 9199,
  },
} as const;

/**
 * Builds the HTTP URL used by an emulator SDK that accepts a URL.
 *
 * @param port Emulator service port.
 * @returns Loopback HTTP URL for the given port.
 */
export function firebaseEmulatorUrl(port: number): string {
  return `http://${FIREBASE_EMULATOR.host}:${port}`;
}
