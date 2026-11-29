import { effect, type Signal } from '@angular/core';
import type { Auth } from 'firebase/auth';

/**
 * Keeps Firebase email language aligned with the UI without loading Auth eagerly.
 * Must be called in an Angular injection context.
 * @param loadAuth Host-owned lazy Auth loader.
 * @param language Current UI language.
 * @returns Lazy loader that updates the Firebase Auth language.
 */
export function localizedAuthLoader(
  loadAuth: () => Promise<Auth>,
  language: Signal<string | null>,
): () => Promise<Auth> {
  let loaded: Auth | undefined;
  const currentLanguage = () => language() ?? 'en';
  effect(() => {
    const current = currentLanguage();
    if (loaded) loaded.languageCode = current;
  });
  return async () => {
    const auth = await loadAuth();
    loaded = auth;
    auth.languageCode = currentLanguage();
    return auth;
  };
}
