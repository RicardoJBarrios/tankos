import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { AccountPage } from './account.page';
import { AuthnStore } from '@tankos/authn';

describe('AccountPage', () => {
  it('shows loading feedback while session observation is initializing', async () => {
    const session = signal({ status: 'initializing' });
    await TestBed.configureTestingModule({
      imports: [AccountPage],
      providers: [
        provideTranslateService({ lang: 'en' }),
        {
          provide: AuthnStore,
          useValue: {
            session,
            identity: () => null,
            sessionVersion: () => 0,
            retrySessionObservation: vi.fn(),
            credentialChangeState: () => ({ pending: false, error: null }),
            accountDeletionState: () => ({ pending: false, error: null }),
          },
        },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).setTranslation('en', {
      tankos: { sessionLoading: 'Checking session' },
    });

    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role=status]')?.textContent).toContain(
      'Checking session',
    );
    expect(fixture.nativeElement.querySelector('authn-account-management')).toBeNull();
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('composes the public account-management component', async () => {
    await TestBed.configureTestingModule({ imports: [AccountPage], providers: [provideTranslateService(), { provide: AuthnStore, useValue: {
      identity: () => null,
      session: () => ({ status: 'anonymous' }),
      credentialChangeState: () => ({ pending: false, error: null }),
      sessionVersion: () => 0,
      accountDeletionState: () => ({ pending: false, error: null }),
    } }] }).compileComponents();
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('authn-account-management')).not.toBeNull();
  });

  it('retries observation errors and refreshes an authenticated session with feedback on failure', async () => {
    const session = signal({ status: 'error' });
    const version = signal(1);
    const retrySessionObservation = vi.fn();
    const refreshSession = vi.fn().mockRejectedValueOnce(new Error('private provider error')).mockResolvedValue(undefined);
    const pending = signal(false);
    const store = {
      session, sessionVersion: version, retrySessionObservation, refreshSession,
      identity: () => session().status === 'authenticated' ? { id: 'one', email: 'one@example.com' } : null,
      verification: () => ({ pending: pending(), error: null }),
      signOutAction: () => ({ pending: false, error: null }),
      sessionRefresh: () => ({ pending: false, error: null }),
      signInState: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
    };
    await TestBed.configureTestingModule({
      imports: [AccountPage],
      providers: [provideTranslateService({ lang: 'en' }), { provide: AuthnStore, useValue: store }],
    }).compileComponents();
    TestBed.inject(TranslateService).setTranslation('en', { tankos: { sessionError: 'Unavailable', retrySession: 'Retry', refreshSession: 'Refresh', refreshFailed: 'Refresh failed' } });
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain('Unavailable');
    fixture.nativeElement.querySelector('button').click();
    expect(retrySessionObservation).toHaveBeenCalledOnce();

    session.set({ status: 'authenticated' });
    fixture.detectChanges();
    pending.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(true);
    pending.set(false);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain('Refresh failed');
    expect(fixture.nativeElement.textContent).not.toContain('private provider error');
    fixture.nativeElement.querySelector('button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(refreshSession).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('[role=alert]')).toBeNull();
  });
});
