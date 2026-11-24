import { injectAsync, InjectionToken } from '@angular/core';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';

/**
 * Lazily provides Firebase services to host application features.
 */
export interface FirebaseServices {
  /** Loads the Firebase Auth SDK and configured Auth instance on demand. */
  auth(): Promise<Auth>;

  /** Loads the Firestore SDK and configured Firestore instance on demand. */
  firestore(): Promise<Firestore>;

  /** Loads the Storage SDK and configured Storage instance on demand. */
  storage(): Promise<FirebaseStorage>;
}

/** Injection token for lazy Firebase service loaders owned by the host. */
export const FIREBASE_SERVICES = new InjectionToken<FirebaseServices>(
  'FIREBASE_SERVICES',
  {
    providedIn: 'root',
    factory: () => {
      const loadAuth = injectAsync(() =>
        import('./firebase-auth.service').then(
          (module) => module.FirebaseAuthService,
        ),
      );
      const loadFirestore = injectAsync(() =>
        import('./firebase-firestore.service').then(
          (module) => module.FirebaseFirestoreService,
        ),
      );
      const loadStorage = injectAsync(() =>
        import('./firebase-storage.service').then(
          (module) => module.FirebaseStorageService,
        ),
      );

      return {
        auth: async () => (await loadAuth()).instance,
        firestore: async () => (await loadFirestore()).instance,
        storage: async () => (await loadStorage()).instance,
      };
    },
  },
);
