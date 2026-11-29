import { inject, Service } from '@angular/core';
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import { environment } from '../../environments/environment';
import { FIREBASE_EMULATOR } from './firebase-emulator';
import { FirebaseAppService } from './firebase-app.service';

@Service()
export class FirebaseFirestoreService {
  readonly instance: Firestore = (() => {
    const firestore = getFirestore(inject(FirebaseAppService).instance);

    if (environment.useFirebaseEmulators) {
      connectFirestoreEmulator(
        firestore,
        FIREBASE_EMULATOR.host,
        FIREBASE_EMULATOR.ports.firestore,
      );
    }

    return firestore;
  })();
}
