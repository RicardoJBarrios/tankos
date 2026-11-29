import {
  ApplicationConfig,
  inject,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideTranslateLoader, provideTranslateService, TranslateLoader, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { provideFirebaseAuthn } from '@tankos/authn/firebase';
import { appRoutes } from './app.routes';
import { FIREBASE_SERVICES } from './firebase/firebase-services';
import { localizedAuthLoader } from './firebase/localized-auth-loader';
import { HOST_TRANSLATIONS } from './app-translations';

class AppTranslationLoader extends TranslateLoader {
  override getTranslation(lang: string) {
    return of(HOST_TRANSLATIONS[lang === 'es' ? 'es' : 'en']);
  }
}

/** Root providers, including the host-selected lazy authentication provider. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    provideTranslateService({
      lang: 'en',
      fallbackLang: 'en',
      loader: provideTranslateLoader(AppTranslationLoader),
    }),
    provideFirebaseAuthn(() => {
      const services = inject(FIREBASE_SERVICES);
      const translations = inject(TranslateService);
      return localizedAuthLoader(() => services.auth(), translations.currentLang);
    }),
    provideZonelessChangeDetection(),
  ],
};
