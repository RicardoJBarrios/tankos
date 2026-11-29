import { inject, Service } from '@angular/core';
import {
  connectStorageEmulator,
  getStorage,
  type FirebaseStorage,
} from 'firebase/storage';
import { environment } from '../../environments/environment';
import { FIREBASE_EMULATOR } from './firebase-emulator';
import { FirebaseAppService } from './firebase-app.service';

@Service()
export class FirebaseStorageService {
  readonly instance: FirebaseStorage = (() => {
    const storage = getStorage(inject(FirebaseAppService).instance);

    if (environment.useFirebaseEmulators) {
      connectStorageEmulator(
        storage,
        FIREBASE_EMULATOR.host,
        FIREBASE_EMULATOR.ports.storage,
      );
    }

    return storage;
  })();
}
