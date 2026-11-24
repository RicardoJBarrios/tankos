import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthnStore } from '../../store/authn.store';
import { AuthnSignInFormComponent } from './authn-sign-in-form.component';

describe('AuthnSignInFormComponent', () => {
  it('renders an accessible native email/password form and delegates to the store', async () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
      const mockStore = {
      signIn,
      signInState: () => ({ pending: false, error: null }),
      signInSchema: { '~standard': { validate: vi.fn(({ value }) => ({ value })) } },
    };
    await TestBed.configureTestingModule({
      imports: [AuthnSignInFormComponent],
      providers: [{ provide: AuthnStore, useValue: mockStore }],
    }).compileComponents();
    const fixture = TestBed.createComponent(AuthnSignInFormComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('label[for="email"]')).not.toBeNull();
    expect(element.querySelector('input#email[type="email"]')).not.toBeNull();
    expect(element.querySelector('label[for="password"]')).not.toBeNull();
    expect(element.querySelector('input#password[type="password"]')).not.toBeNull();
    expect(element.querySelector('[role="alert"]')).toBeNull();

    const email = element.querySelector<HTMLInputElement>('#email')!;
    const password = element.querySelector<HTMLInputElement>('#password')!;
    email.value = 'person@example.com';
    email.dispatchEvent(new Event('input'));
    password.value = 'secret';
    password.dispatchEvent(new Event('input'));
    const form = element.querySelector('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(signIn).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'secret',
    });
  });

  it('shows a generic accessible error without exposing provider details', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthnSignInFormComponent],
      providers: [{
        provide: AuthnStore,
         useValue: {
           signIn: vi.fn(),
           signInState: () => ({ pending: false, error: 'invalid-credentials' }),
           signInSchema: { '~standard': { validate: vi.fn(({ value }) => ({ value })) } },
         },
      }],
    }).compileComponents();
    const fixture = TestBed.createComponent(AuthnSignInFormComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent)
      .toContain('Sign-in failed');
  });
});
