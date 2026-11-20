import { inject, Service } from '@angular/core';
import {
  connectStorageEmulator,
  getStorage,
  type FirebaseStorage,
} from 'firebase/storage';
import { environment } from '../../environments/environment';
import { FirebaseAppService } from './firebase-app.service';

@Service()
export class FirebaseStorageService {
  readonly instance: FirebaseStorage = (() => {
    const storage = getStorage(inject(FirebaseAppService).instance);

    if (environment.useFirebaseEmulators) {
      connectStorageEmulator(storage, '127.0.0.1', 9199);
    }

    return storage;
  })();
}
