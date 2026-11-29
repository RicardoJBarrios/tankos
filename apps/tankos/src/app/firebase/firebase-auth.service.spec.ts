import { TestBed } from '@angular/core/testing';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import { describe, expect, it, vi } from 'vitest';
import { FirebaseAppService } from './firebase-app.service';
import { FirebaseAuthService } from './firebase-auth.service';

vi.mock('firebase/auth', () => ({
  browserLocalPersistence: { name: 'local' },
  browserSessionPersistence: { name: 'session' },
  indexedDBLocalPersistence: { name: 'indexedDB' },
  initializeAuth: vi.fn(() => ({ name: 'auth' })),
  connectAuthEmulator: vi.fn(),
}));

describe('FirebaseAuthService', () => {
  it('preserves browser persistence defaults without initializing a popup resolver', () => {
    const app = { name: 'app' };
    TestBed.configureTestingModule({
      providers: [{ provide: FirebaseAppService, useValue: { instance: app } }],
    });

    const service = TestBed.inject(FirebaseAuthService);

    expect(initializeAuth).toHaveBeenCalledWith(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
    });
    expect(service.instance).toBe(vi.mocked(initializeAuth).mock.results[0].value);
    expect(connectAuthEmulator).toHaveBeenCalledWith(
      service.instance,
      'http://127.0.0.1:9099',
      { disableWarnings: true },
    );
  });
});
