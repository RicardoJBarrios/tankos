import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { AuthnStore } from '@tankos/authn';
import { describe, expect, it, vi } from 'vitest';
import { SignInPage } from './sign-in.page';

function createAuthnStoreMock(options: {
  session?: () => { status: string };
  retrySessionObservation?: ReturnType<typeof vi.fn>;
} = {}) {
  const retrySessionObservation = options.retrySessionObservation ?? vi.fn();

  return {
    credentialChangeState: () => ({ pending: false, error: null }),
    accountDeletionState: () => ({ pending: false, error: null }),
    signIn: vi.fn(),
    signInState: () => ({ pending: false, error: null }),
    verification: () => ({ pending: false, error: null }),
    signOutAction: () => ({ pending: false, error: null }),
    sessionRefresh: () => ({ pending: false, error: null }),
    recovery: () => ({ pending: false, error: null }),
    session: options.session ?? (() => ({ status: 'anonymous' })),
    sessionVersion: () => 0,
    requestPasswordReset: vi.fn(),
    retrySessionObservation,
  };
}

describe('SignInPage', () => {
  it('composes the exported reusable authentication form', async () => {
    await TestBed.configureTestingModule({
      imports: [SignInPage],
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: AuthnStore, useValue: createAuthnStoreMock() },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).setTranslation('en', { tankos: { signIn: 'Sign in' } });
    const fixture = TestBed.createComponent(SignInPage);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Sign in');
    expect(fixture.nativeElement.querySelector('authn-sign-in-form')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('authn-recovery-form')).not.toBeNull();
  });

  it('offers a host-owned account link after authentication', async () => {
    const store = createAuthnStoreMock({
      session: () => ({ status: 'authenticated' }),
    });
    await TestBed.configureTestingModule({
      imports: [SignInPage],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: AuthnStore, useValue: store },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).setTranslation('en', { tankos: { signedIn: 'Signed in', continueToAccount: 'Continue to account' } });
    const fixture = TestBed.createComponent(SignInPage);
    fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('a') as HTMLAnchorElement;
    expect(link.textContent).toContain('Continue to account');
    expect(link.getAttribute('href')).toBe('/account');
    expect(fixture.nativeElement.querySelector('authn-sign-in-form')).toBeNull();
  });

  it('shows loading and lets the user retry a failed session observation', async () => {
    const session = signal({ status: 'initializing' });
    const retrySessionObservation = vi.fn();
    const store = createAuthnStoreMock({ session, retrySessionObservation });
    await TestBed.configureTestingModule({
      imports: [SignInPage],
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: AuthnStore, useValue: store },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).setTranslation('en', { tankos: { sessionLoading: 'Checking', sessionError: 'Unavailable', retrySession: 'Retry' } });
    const fixture = TestBed.createComponent(SignInPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=status]')?.textContent).toContain('Checking');
    expect(fixture.nativeElement.querySelector('authn-sign-in-form')).toBeNull();
    session.set({ status: 'error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain('Unavailable');
    fixture.nativeElement.querySelector('button').click();
    expect(retrySessionObservation).toHaveBeenCalledOnce();
  });
});
