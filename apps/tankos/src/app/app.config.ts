import {
  ApplicationConfig,
  inject,
  provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { AuthnStore } from '@tankos/authn';
import { appRoutes } from './app.routes';
import { FIREBASE_SERVICES } from './firebase/firebase-services';

/** Root providers; lazy authentication configuration is setup owned by AuthnStore. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes),
    AuthnStore.provideRuntime(() => {
      const services = inject(FIREBASE_SERVICES);
      return () => services.auth();
    }),
    provideZonelessChangeDetection(),
  ],
};
