import { injectAsync, InjectionToken } from '@angular/core';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';

export interface FirebaseServices {
  auth(): Promise<Auth>;
  firestore(): Promise<Firestore>;
  storage(): Promise<FirebaseStorage>;
}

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
