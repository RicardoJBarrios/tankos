import { inject, Service } from '@angular/core';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { environment } from '../../environments/environment';
import { FirebaseAppService } from './firebase-app.service';

/** Lazily initializes Firebase Auth and connects the approved local emulator. */
@Service()
export class FirebaseAuthService {
  /** Initialized Auth instance, created only when the service is requested. */
  readonly instance: Auth = (() => {
    const auth = getAuth(inject(FirebaseAppService).instance);

    if (environment.useFirebaseEmulators) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', {
        disableWarnings: true,
      });
    }

    return auth;
  })();
}
