import { inject, Service } from '@angular/core';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { environment } from '../../environments/environment';
import { FIREBASE_EMULATOR, firebaseEmulatorUrl } from './firebase-emulator';
import { FirebaseAppService } from './firebase-app.service';

/** Lazily initializes Firebase Auth and connects the approved local emulator. */
@Service()
export class FirebaseAuthService {
  /** Initialized Auth instance, created only when the service is requested. */
  readonly instance: Auth = (() => {
    // Keep the browser defaults without eagerly loading the popup/redirect resolver.
    const auth = initializeAuth(inject(FirebaseAppService).instance, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
    });

    if (environment.useFirebaseEmulators) {
      connectAuthEmulator(
        auth,
        firebaseEmulatorUrl(FIREBASE_EMULATOR.ports.auth),
        {
          disableWarnings: true,
        },
      );
    }

    return auth;
  })();
}
