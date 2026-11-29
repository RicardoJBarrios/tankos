import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Auth } from 'firebase/auth';
import { describe, expect, it, vi } from 'vitest';
import { localizedAuthLoader } from './localized-auth-loader';

describe('localizedAuthLoader', () => {
  it('loads Auth only on demand and updates its language after UI changes', async () => {
    const language = signal<string | null>('en');
    const auth = { languageCode: null } as unknown as Auth;
    const load = vi.fn().mockResolvedValue(auth);
    const getAuth = TestBed.runInInjectionContext(() => localizedAuthLoader(load, language));
    TestBed.tick();
    language.set('es');
    TestBed.tick();
    expect(load).not.toHaveBeenCalled();
    expect(await getAuth()).toBe(auth);
    expect(auth.languageCode).toBe('es');
    language.set('en');
    TestBed.tick();
    expect(auth.languageCode).toBe('en');
  });

  it('uses the latest language when the UI changes during loading', async () => {
    const language = signal<string | null>('en');
    const auth = { languageCode: null } as unknown as Auth;
    let finish!: (auth: Auth) => void;
    const getAuth = TestBed.runInInjectionContext(() =>
      localizedAuthLoader(() => new Promise<Auth>((resolve) => { finish = resolve; }), language),
    );
    const pending = getAuth();
    language.set('es');
    finish(auth);
    await pending;
    expect(auth.languageCode).toBe('es');
  });

  it('falls back to English both on load and on later language changes', async () => {
    const language = signal<string | null>(null);
    const auth = { languageCode: null } as unknown as Auth;
    const getAuth = TestBed.runInInjectionContext(() =>
      localizedAuthLoader(async () => auth, language),
    );
    await getAuth();
    expect(auth.languageCode).toBe('en');
    language.set('es');
    TestBed.tick();
    expect(auth.languageCode).toBe('es');
    language.set(null);
    TestBed.tick();
    expect(auth.languageCode).toBe('en');
  });
});
