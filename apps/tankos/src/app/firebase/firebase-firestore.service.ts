import { inject, Service } from '@angular/core';
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import { environment } from '../../environments/environment';
import { FirebaseAppService } from './firebase-app.service';

@Service()
export class FirebaseFirestoreService {
  readonly instance: Firestore = (() => {
    const firestore = getFirestore(inject(FirebaseAppService).instance);

    if (environment.useFirebaseEmulators) {
      connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    }

    return firestore;
  })();
}
