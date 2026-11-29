import { TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { testTranslations } from '../test-translations';
import { AuthnStore } from '../../store/authn.store';
import { provideAuthnOperationTimeout, provideAuthnRuntime, type AuthnRuntime } from '../../store/authn-runtime';
import { AuthnSignInFormComponent } from '@tankos/authn/ui';
import { AuthnRecoveryFormComponent } from '../recovery/authn-recovery-form.component';

@Component({
  imports: [AuthnSignInFormComponent, AuthnRecoveryFormComponent],
  template: '<authn-sign-in-form /><authn-recovery-form />',
})
class CombinedFormsHost {}

const idleAction = () => ({ pending: false, error: null });
const idleStore = () => ({
  verification: idleAction,
  signOutAction: idleAction,
  sessionRefresh: idleAction,
  sessionVersion: () => 0,
  signInState: idleAction,
  credentialChangeState: idleAction,
  accountDeletionState: idleAction,
});

describe('AuthnSignInFormComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [testTranslations] }));

  async function createFixture(overrides: object = {}) {
    await TestBed.configureTestingModule({
      imports: [AuthnSignInFormComponent],
      providers: [{ provide: AuthnStore, useValue: { ...idleStore(), ...overrides } }],
    }).compileComponents();
    return TestBed.createComponent(AuthnSignInFormComponent);
  }

  it('shows a pending sensitive operation and the anonymous unknown deletion result', async () => {
    const deletion = signal({ pending: true, error: null as string | null });
    const fixture = await createFixture({ accountDeletionState: deletion });
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role=status]')?.textContent).toContain('still in progress');
    expect(element.querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true);
    deletion.set({ pending: false, error: 'outcome-unknown' });
    await fixture.whenStable();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('result is unknown');
  });

  it('announces a pending credential change without broadening the pending scope', async () => {
    const credentialChange = signal({ pending: true, error: null as string | null });
    const fixture = await createFixture({ credentialChangeState: credentialChange });
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role=status]')?.textContent)
      .toContain('still in progress');
  });

  it.each(['verification', 'signOutAction', 'sessionRefresh'])('disables valid sign-in while %s remains pending', async (action) => {
    const pending = signal({ pending: true });
    const fixture = await createFixture({ [action]: pending });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    for (const [selector, value] of [['input[type=email]', 'person@example.com'], ['input[type=password]', 'secret']]) {
      const input = element.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    const button = element.querySelector<HTMLButtonElement>('button[type=submit]')!;
    expect(button.disabled).toBe(true);
    pending.set({ pending: false });
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
  });

  it('shows the unknown credential result in the sign-in form', async () => {
    const fixture = await createFixture({
      credentialChangeState: () => ({ pending: false, error: 'outcome-unknown' }),
    });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role=alert]')?.textContent).toContain('result is unknown');
  });
  it('renders an accessible native email/password form and delegates to the store', async () => {
    const signIn = vi.fn().mockResolvedValue(undefined);
    const fixture = await createFixture({ signIn });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const email = element.querySelector<HTMLInputElement>('input[type="email"]')!;
    const password = element.querySelector<HTMLInputElement>('input[type="password"]')!;
    expect(email.labels?.[0]?.textContent).toContain('Email');
    expect(password.labels?.[0]?.textContent).toContain('Password');
    expect(element.querySelector('[role="alert"]')).toBeNull();

    email.value = 'person@example.com';
    email.dispatchEvent(new Event('input'));
    password.value = 'secret';
    password.dispatchEvent(new Event('input'));
    const form = element.querySelector('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(signIn).toHaveBeenCalledWith({
      email: 'person@example.com',
      password: 'secret',
    });
    expect(password.value).toBe('');
  });

  it('announces an uncertain sign-in and stays locked until the provider settles', async () => {
    let finish!: () => void;
    const signInValidated = vi.fn(async (_credentials, guard: () => void) => {
      guard();
      await new Promise<void>((resolve) => { finish = resolve; });
    });
    const runtime: AuthnRuntime = {
      createUseCases: vi.fn(),
      signInValidated,
      createCredentialChangeUseCases: vi.fn(),
      createAccountDeletionUseCases: vi.fn(),
      createEmailVerificationUseCases: vi.fn(),
      signOut: vi.fn(),
      refreshSession: vi.fn(),
      observeSession: () => () => undefined,
    };
    await TestBed.configureTestingModule({
      imports: [AuthnSignInFormComponent],
      providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(100)],
    }).compileComponents();
    const fixture = TestBed.createComponent(AuthnSignInFormComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    for (const [selector, value] of [['input[type=email]', 'person@example.com'], ['input[type=password]', 'secret']]) {
      const input = element.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    const button = element.querySelector<HTMLButtonElement>('button[type=submit]')!;
    element.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(signInValidated).toHaveBeenCalledOnce());
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector('[role=alert]')?.textContent).toContain('result is unknown');
    });
    expect(button.disabled).toBe(true);
    expect(signInValidated).toHaveBeenCalledOnce();
    finish();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(TestBed.inject(AuthnStore).signInState().pending).toBe(false);
    });
    expect(element.querySelector('[role=alert]')?.textContent).toContain('result is unknown');
  });

  it('clears a password on session transitions, including a return to the same user', async () => {
    const sessionVersion = signal(0);
    const fixture = await createFixture({ sessionVersion });
    fixture.detectChanges();
    const password = fixture.nativeElement.querySelector('input[type=password]') as HTMLInputElement;
    password.value = 'old-secret';
    password.dispatchEvent(new Event('input'));
    sessionVersion.set(2);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(password.value).toBe('');
  });

  it('shows field feedback only after interaction and clears it when corrected', async () => {
    const fixture = await createFixture();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const email = element.querySelector<HTMLInputElement>('input[type=email]')!;
    const password = element.querySelector<HTMLInputElement>('input[type=password]')!;
    expect(email.hasAttribute('aria-invalid')).toBe(false);
    email.dispatchEvent(new Event('blur'));
    password.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-invalid')).toBe('true');
    for (const input of [email, password]) {
      const id = input.getAttribute('aria-describedby');
      expect(id).toBeTruthy();
      expect(element.querySelector(`[id="${id}"]`)?.textContent).toContain(
        input === email ? 'Enter a valid email address.' : 'Enter your password.',
      );
    }
    expect(element.textContent).toContain('Enter a valid email address.');
    expect(element.textContent).toContain('Enter your password.');
    email.value = 'person@example.com';
    email.dispatchEvent(new Event('input'));
    password.value = 'secret';
    password.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(email.hasAttribute('aria-invalid')).toBe(false);
    expect(password.hasAttribute('aria-invalid')).toBe(false);
    expect(email.hasAttribute('aria-describedby')).toBe(false);
    expect(password.hasAttribute('aria-describedby')).toBe(false);
  });

  it('associates labels with the correct inputs across multiple instances', async () => {
    await TestBed.configureTestingModule({
      imports: [AuthnSignInFormComponent],
      providers: [{ provide: AuthnStore, useValue: idleStore() }],
    }).compileComponents();
    const fixtures = [TestBed.createComponent(AuthnSignInFormComponent), TestBed.createComponent(AuthnSignInFormComponent)];
    await Promise.all(fixtures.map((fixture) => fixture.whenStable()));
    for (const fixture of fixtures) {
      fixture.detectChanges();
      const inputs = (fixture.nativeElement as HTMLElement).querySelectorAll('input');
      for (const input of inputs) {
        expect(input.labels).toHaveLength(1);
        expect(input.labels?.[0].contains(input)).toBe(true);
        input.dispatchEvent(new Event('blur'));
      }
      fixture.detectChanges();
    }
    const ids = fixtures.flatMap((fixture) => Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('input'),
      (input) => input.getAttribute('aria-describedby'),
    ));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('resolves unique validation descriptions across sign-in and recovery forms', async () => {
    await TestBed.configureTestingModule({
      imports: [CombinedFormsHost],
      providers: [{ provide: AuthnStore, useValue: { ...idleStore(), recovery: idleAction } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(CombinedFormsHost);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const signIn = host.querySelector('authn-sign-in-form')!;
    const recovery = host.querySelector('authn-recovery-form')!;
    const inputs = [
      signIn.querySelector<HTMLInputElement>('input[type=email]')!,
      signIn.querySelector<HTMLInputElement>('input[type=password]')!,
      recovery.querySelector<HTMLInputElement>('input[type=email]')!,
    ];
    for (const input of inputs) input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();

    const ids = inputs.map((input) => input.getAttribute('aria-describedby'));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(inputs.length);
    for (const [index, input] of inputs.entries()) {
      const id = ids[index]!;
      const matches = Array.from(document.querySelectorAll('[id]')).filter((element) => element.id === id);
      expect(matches).toHaveLength(1);
      expect(input.closest('authn-sign-in-form, authn-recovery-form')?.contains(matches[0])).toBe(true);
      expect(matches[0].textContent).toContain(index === 1 ? 'Enter your password.' : 'Enter a valid email address.');
    }
  });

  it('shows a generic accessible error without exposing provider details', async () => {
    const fixture = await createFixture({
      signIn: vi.fn(),
      signInState: () => ({ pending: false, error: 'invalid-credentials' }),
    });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent)
      .toContain('Sign-in failed');
  });
});
