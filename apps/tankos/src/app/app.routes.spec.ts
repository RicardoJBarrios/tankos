import { appRoutes } from './app.routes';

describe('app routes', () => {
  it.each(['', '**'])('redirects the %s route to sign-in', (path) => {
    expect(appRoutes.find((route) => route.path === path)).toMatchObject({
      path,
      redirectTo: '/sign-in',
    });
  });

  it('requires an exact match for the root redirect', () => {
    expect(appRoutes.find((route) => route.path === '')?.pathMatch).toBe('full');
  });
});
