import { provideChildTranslateService, provideTranslateLoader, TranslateLoader } from '@ngx-translate/core';
import { defer, from, map, of } from 'rxjs';

type AuthnMessages = typeof import('./en').default;

/** Host-provided replacements for individual authentication messages, grouped by language. */
export type AuthnTranslationOverrides = Readonly<Record<string, Partial<Record<keyof AuthnMessages, string>>>>;

class AuthnTranslationLoader extends TranslateLoader {
  constructor(private readonly overrides: AuthnTranslationOverrides) {
    super();
  }

  override getTranslation(lang: string) {
    if (lang !== 'en' && lang !== 'es') {
      return of({ authn: this.overrides[lang] ?? {} });
    }
    return defer(() => from(lang === 'es' ? import('./es') : import('./en'))).pipe(
      map(({ default: authn }) => ({ authn: { ...authn, ...this.overrides[lang] } })),
    );
  }
}

/**
 * Provides lazily loaded authentication translations connected to the host language.
 * @param overrides - Optional host replacements applied after the library's messages.
 */
export function provideAuthnTranslations(overrides: AuthnTranslationOverrides = {}) {
  return provideChildTranslateService({
    loader: provideTranslateLoader(() => new AuthnTranslationLoader(overrides)),
  });
}
