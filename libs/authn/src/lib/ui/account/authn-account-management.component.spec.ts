import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { testTranslations } from '../test-translations';
import { AuthnStore } from '../../store/authn.store';
import { AuthnAccountManagementComponent } from '@tankos/authn/ui';

const idleAction = () => ({ pending: false, error: null });
const sessionActions = { verification: idleAction, signOutAction: idleAction, sessionRefresh: idleAction, signInState: idleAction };

async function createAccountFixture(store: object) {
  await TestBed.configureTestingModule({
    imports: [AuthnAccountManagementComponent],
    providers: [{ provide: AuthnStore, useValue: { ...sessionActions, ...store } }],
  }).compileComponents();
  const fixture = TestBed.createComponent(AuthnAccountManagementComponent);
  fixture.detectChanges();
  return fixture;
}

describe('AuthnAccountManagementComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [testTranslations] }));
  it('rejects invalid account inputs and exposes localized field feedback', async () => {
    const store = {
      identity: () => ({ id: 'first', email: 'a@example.com' }), sessionVersion: () => 0,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
      changePassword: vi.fn(), changeEmail: vi.fn(), deleteAccount: vi.fn(),
    };
    const fixture = await createAccountFixture(store);
    const element = fixture.nativeElement as HTMLElement;
    const [passwordForm, emailForm] = element.querySelectorAll('form');
    passwordForm.dispatchEvent(new Event('submit', { cancelable: true }));
    emailForm.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(store.changePassword).not.toHaveBeenCalled();
    expect(store.changeEmail).not.toHaveBeenCalled();
    expect(passwordForm.querySelectorAll('[aria-invalid=true]')).toHaveLength(2);
    expect(emailForm.querySelectorAll('[aria-invalid=true]')).toHaveLength(2);
    expect(passwordForm.textContent).toContain('Enter a new password.');
    expect(emailForm.textContent).toContain('Enter a valid email address.');
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Delete account'))!.click();
    fixture.detectChanges();
    const deletion = element.querySelectorAll('form')[2];
    deletion.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(store.deleteAccount).not.toHaveBeenCalled();
    expect(deletion.querySelector('[aria-invalid=true]')).not.toBeNull();
    const inputs = [...element.querySelectorAll<HTMLInputElement>('input')];
    const messages = ['Enter your password.', 'Enter a new password.', 'Enter your password.', 'Enter a valid email address.', 'Enter your password.'];
    const ids = inputs.map((input, index) => {
      expect(input.getAttribute('aria-invalid')).toBe('true');
      const id = input.getAttribute('aria-describedby');
      expect(id).toBeTruthy();
      expect(element.querySelector(`[id="${id}"]`)?.textContent).toContain(messages[index]);
      return id;
    });
    expect(new Set(ids).size).toBe(inputs.length);
    inputs.forEach((input, index) => {
      input.value = index === 3 ? 'new@example.com' : 'password';
      input.dispatchEvent(new Event('input'));
    });
    fixture.detectChanges();
    inputs.forEach((input) => {
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      expect(input.hasAttribute('aria-describedby')).toBe(false);
    });
    ids.forEach((id) => expect(element.querySelector(`[id="${id}"]`)).toBeNull());
  });
  it('shows the display name when the identity has no email', async () => {
    const store = {
      identity: () => ({ id: 'first', displayName: 'Account One' }),
      sessionVersion: () => 1,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
    };
    const fixture = await createAccountFixture(store);
    expect(fixture.nativeElement.textContent).toContain('Signed in as Account One.');
    expect(fixture.nativeElement.textContent).not.toContain('{{email}}');
    expect(fixture.nativeElement.textContent).not.toContain('Send verification email');
  });

  it('clears secrets on a new session and ignores late results from the previous one', async () => {
    const user = { id: 'first', email: 'a@example.com' };
    const identity = signal<typeof user | null>(user);
    const sessionVersion = signal(1);
    let completePassword!: () => void;
    let failVerification!: (error: Error) => void;
    const store = {
      identity, sessionVersion,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
      changePassword: vi.fn(() => new Promise<void>((resolve) => { completePassword = resolve; })),
      sendVerificationEmail: vi.fn(() => new Promise<void>((_, reject) => { failVerification = reject; })),
    };
    const fixture = await createAccountFixture(store);
    const element = fixture.nativeElement as HTMLElement;
    const setInput = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const inputs = element.querySelectorAll<HTMLInputElement>('input');
    setInput(inputs[0], 'old-secret');
    setInput(inputs[1], 'new-secret');
    setInput(inputs[2], 'other-secret');
    element.querySelectorAll('form')[0].dispatchEvent(new Event('submit', { cancelable: true }));
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Send verification'))!.click();
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Delete account'))!.click();
    fixture.detectChanges();
    setInput(element.querySelectorAll<HTMLInputElement>('input')[4], 'delete-secret');
    identity.set(null);
    sessionVersion.update((value) => value + 1);
    identity.set(user);
    sessionVersion.update((value) => value + 1);
    fixture.detectChanges();
    expect([...element.querySelectorAll<HTMLInputElement>('input')].every((input) => input.value === '')).toBe(true);
    expect(element.textContent).not.toContain('This permanently deletes your account');
    setInput(element.querySelectorAll<HTMLInputElement>('input')[0], 'new-session-secret');
    completePassword();
    failVerification(new Error('late failure'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector<HTMLInputElement>('input')?.value).toBe('new-session-secret');
    expect(element.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it.each(['password', 'email'] as const)('does not restore %s confirmation after the same user signs in again', async (operation) => {
    const user = { id: 'first', email: 'a@example.com' };
    const identity = signal<typeof user | null>(user);
    const store = {
      identity,
      sessionVersion: () => 0,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
      changePassword: vi.fn().mockResolvedValue(undefined),
      changeEmail: vi.fn().mockResolvedValue(undefined),
    };
    const fixture = await createAccountFixture(store);
    const element = fixture.nativeElement as HTMLElement;
    const inputs = element.querySelectorAll<HTMLInputElement>('input');
    const index = operation === 'password' ? 0 : 2;
    for (const [input, value] of [[inputs[index], 'password'], [inputs[index + 1], operation === 'password' ? 'new-password' : 'new@example.com']] as const) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    element.querySelectorAll('form')[operation === 'password' ? 0 : 1].dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')?.textContent?.trim()).not.toBe('');
    identity.set(null);
    fixture.detectChanges();
    expect(element.textContent).toContain('Please sign in');
    identity.set(user);
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')?.textContent?.trim()).toBe('');
  });

  it('announces successful credential changes and clears success on retry or identity change', async () => {
    const identity = signal<{ id: string; email: string } | null>({ id: 'first', email: 'a@example.com' });
    const store = {
      identity,
      sessionVersion: () => 0,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
      changePassword: vi.fn().mockResolvedValue(undefined),
      changeEmail: vi.fn().mockResolvedValue(undefined),
    };
    const fixture = await createAccountFixture(store);
    const element = fixture.nativeElement as HTMLElement;
    const [password, email] = element.querySelectorAll('form');
    const status = element.querySelector('[role="status"]')!;
    const fillForm = (form: HTMLFormElement, values: string[]) => {
      form.querySelectorAll('input').forEach((input, index) => {
        input.value = values[index];
        input.dispatchEvent(new Event('input'));
      });
    };
    fillForm(password, ['password', 'new-password']);
    password.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(status.textContent).toContain('Your password has been updated.');
    fillForm(email, ['password', 'new@example.com']);
    email.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(status.textContent).toContain('Your email will change after verification.');
    store.changeEmail.mockRejectedValueOnce(new Error('failed'));
    fillForm(email, ['password', 'another@example.com']);
    email.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('');
    fillForm(password, ['password', 'new-password']);
    password.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    identity.set({ id: 'second', email: 'b@example.com' });
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('');
  });

  it('shows sign-in guidance when anonymous', async () => {
    await TestBed.configureTestingModule({ imports: [AuthnAccountManagementComponent], providers: [{
      provide: AuthnStore,
      useValue: { identity: () => null, sessionVersion: () => 0, credentialChangeState: () => ({ pending: false, error: null }), accountDeletionState: () => ({ pending: false, error: null }) },
    }] }).compileComponents();
    const fixture = TestBed.createComponent(AuthnAccountManagementComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Please sign in');
  });

  it('announces an unresolved sensitive operation and does not offer cancellation once submitted', async () => {
    const deletion = signal({ pending: false, error: null as string | null });
    const store = {
      ...sessionActions, identity: () => ({ id: 'first', email: 'a@example.com' }), sessionVersion: () => 0,
      credentialChangeState: idleAction, accountDeletionState: deletion,
    };
    await TestBed.configureTestingModule({ imports: [AuthnAccountManagementComponent], providers: [{ provide: AuthnStore, useValue: store }] }).compileComponents();
    const fixture = TestBed.createComponent(AuthnAccountManagementComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Delete account'))!.click();
    await fixture.whenStable();
    deletion.set({ pending: true, error: null });
    await fixture.whenStable();
    expect(element.querySelector('[role=status]')?.textContent).toContain('still in progress');
    expect([...element.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Cancel')?.disabled).toBe(true);
  });

  it('shows only the unknown deletion warning in anonymous account view', async () => {
    const store = { identity: () => null, sessionVersion: () => 1, credentialChangeState: idleAction, accountDeletionState: () => ({ pending: false, error: 'outcome-unknown' }) };
    await TestBed.configureTestingModule({ imports: [AuthnAccountManagementComponent], providers: [{ provide: AuthnStore, useValue: store }] }).compileComponents();
    const fixture = TestBed.createComponent(AuthnAccountManagementComponent);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role=alert]')?.textContent).toContain('result is unknown');
  });

  it('opens an explicit deletion confirmation before permitting submission', async () => {
    const store = { identity: () => ({ email: 'a@example.com' }), sessionVersion: () => 0, accountAction: () => ({ pending: false, error: null }), credentialChangeState: () => ({ pending: false, error: null }), accountDeletionState: () => ({ pending: false, error: null }), changePassword: vi.fn(), changeEmail: vi.fn(), deleteAccount: vi.fn() };
    const fixture = await createAccountFixture(store);
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((candidate) => candidate.textContent?.includes('Delete account'))!;
    button.click();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('This permanently deletes your account');
    expect(store.deleteAccount).not.toHaveBeenCalled();
    const inputs = (fixture.nativeElement as HTMLElement).querySelectorAll('input');
    for (const input of inputs) {
      expect(input.labels).toHaveLength(1);
      expect(input.labels?.[0]?.textContent).toMatch(/password|email/i);
    }
  });

  it('requests verification and sign-out through the store', async () => {
    const store = {
      identity: () => ({ email: 'a@example.com' }),
      sessionVersion: () => 0,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
      sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
      signOut: vi.fn().mockResolvedValue(undefined),
    };
    const fixture = await createAccountFixture(store);
    const element = fixture.nativeElement as HTMLElement;
    const buttons = [...element.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.includes('Send verification'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(store.sendVerificationEmail).toHaveBeenCalledOnce();
    expect(element.querySelector('[role="status"]')?.textContent).toContain('requested');
    buttons.find((button) => button.textContent?.includes('Sign out'))!.click();
    await fixture.whenStable();
    expect(store.signOut).toHaveBeenCalledOnce();
  });

  it('reports failures without leaking provider details', async () => {
    const store = {
      identity: () => ({ email: 'a@example.com' }),
      sessionVersion: () => 0,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
      sendVerificationEmail: vi.fn().mockRejectedValue(new Error('provider details')),
    };
    const fixture = await createAccountFixture(store);
    const element = fixture.nativeElement as HTMLElement;
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Send verification'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('could not be completed');
    expect(element.textContent).not.toContain('provider details');
  });

  it('shows the ambiguous verification warning instead of a generic retry error', async () => {
    const verification = signal({ pending: false, error: null as string | null });
    const store = {
      ...sessionActions, identity: () => ({ id: 'first', email: 'a@example.com' }), sessionVersion: () => 0,
      credentialChangeState: idleAction, accountDeletionState: idleAction, verification,
      sendVerificationEmail: vi.fn(async () => {
        verification.set({ pending: false, error: 'outcome-unknown' });
        throw new Error('provider details');
      }),
    };
    await TestBed.configureTestingModule({ imports: [AuthnAccountManagementComponent], providers: [{ provide: AuthnStore, useValue: store }] }).compileComponents();
    const fixture = TestBed.createComponent(AuthnAccountManagementComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Send verification'))!.click();
    await fixture.whenStable();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('An email may arrive');
    expect(element.textContent).not.toContain('could not be completed');
    expect(element.textContent).not.toContain('provider details');
  });

  it.each(['verification', 'signOutAction', 'sessionRefresh', 'signInState', 'credentialChangeState', 'accountDeletionState'] as const)('disables account actions while %s is pending', async (action) => {
    const store = {
      identity: () => ({ email: 'a@example.com' }),
      sessionVersion: () => 0,
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
      [action]: () => ({ pending: true, error: null }),
    };
    const fixture = await createAccountFixture(store);
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(buttons.find((button) => button.textContent?.includes('Send verification'))!.disabled).toBe(true);
    expect(buttons.find((button) => button.textContent?.includes('Sign out'))!.disabled).toBe(true);
    expect(buttons.find((button) => button.textContent?.includes('Update password'))!.disabled).toBe(true);
    expect(buttons.find((button) => button.textContent?.includes('Request email change'))!.disabled).toBe(true);
    expect(buttons.find((button) => button.textContent?.includes('Delete account'))!.disabled).toBe(true);
  });

  it('does not offer email verification for an identity without an email', async () => {
    const store = {
      identity: () => ({ displayName: 'Person' }),
      sessionVersion: () => 0,
      accountAction: () => ({ pending: false, error: null }),
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
    };
    const fixture = await createAccountFixture(store);
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(buttons.some((button) => button.textContent?.includes('Send verification'))).toBe(false);
    expect(buttons.some((button) => button.textContent?.includes('Sign out'))).toBe(true);
  });
});
