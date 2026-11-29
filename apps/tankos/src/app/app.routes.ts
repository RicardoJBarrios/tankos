import { Route } from '@angular/router';

/** Host application routes; authentication UI is loaded only when navigated to. */
export const appRoutes: Route[] = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: '/sign-in',
  },
  {
    path: 'sign-in',
    loadComponent: () =>
      import('./sign-in/sign-in.page').then((module) => module.SignInPage),
  },
  {
    path: 'account',
    loadComponent: () =>
      import('./account/account.page').then((module) => module.AccountPage),
  },
  {
    path: '**',
    redirectTo: '/sign-in',
  },
];
