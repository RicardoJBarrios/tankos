import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { testTranslations } from '../test-translations';
import { AuthnStore } from '../../store/authn.store';
import { AuthnRecoveryFormComponent } from '@tankos/authn/ui';

describe('AuthnRecoveryFormComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [testTranslations] }));

  async function createFixture(store: {
    requestPasswordReset: (email: string) => Promise<void>;
    sessionVersion: () => number;
    recovery: () => { pending: boolean; error: string | null };
  }) {
    await TestBed.configureTestingModule({
      imports: [AuthnRecoveryFormComponent],
      providers: [{ provide: AuthnStore, useValue: store }],
    }).compileComponents();
    const fixture = TestBed.createComponent(AuthnRecoveryFormComponent);
    fixture.detectChanges();
    return fixture;
  }

  function submitEmail(element: HTMLElement, email: string): void {
    const input = element.querySelector<HTMLInputElement>('input')!;
    input.value = email;
    input.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  it('validates and submits an email to the store, with a non-enumerating response', async () => {
    const requestPasswordReset = vi.fn().mockResolvedValue(undefined);
    const fixture = await createFixture({
      requestPasswordReset, sessionVersion: () => 0,
      recovery: () => ({ pending: false, error: null }),
    });
    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector<HTMLInputElement>('input')!;
    expect(input.labels?.[0]?.textContent).toContain('Email');
    expect(input.labels?.[0]?.contains(input)).toBe(true);
    submitEmail(element, 'bad');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(requestPasswordReset).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const descriptionId = input.getAttribute('aria-describedby');
    expect(descriptionId).toBeTruthy();
    expect(element.querySelector(`[id="${descriptionId}"]`)?.textContent).toContain('Enter a valid email');
    submitEmail(element, 'person@example.com');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(requestPasswordReset).toHaveBeenCalledWith('person@example.com');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(element.querySelector('[role="status"]')?.textContent).toContain('If an account exists');
  });

  it('reports failures accessibly without displaying provider details', async () => {
    const fixture = await createFixture({
      requestPasswordReset: vi.fn(), sessionVersion: () => 0,
      recovery: () => ({ pending: false, error: 'operation-failed' }),
    });
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent)
      .toContain('Unable to process');
  });

  it('reports an uncertain network outcome without claiming delivery or retrying', async () => {
    const recovery = signal<{ pending: boolean; error: string | null }>({ pending: false, error: null });
    const requestPasswordReset = vi.fn(async () => {
      recovery.set({ pending: false, error: 'outcome-unknown' });
      throw new Error('private provider detail');
    });
    const fixture = await createFixture({ requestPasswordReset, sessionVersion: () => 0, recovery });
    const element = fixture.nativeElement as HTMLElement;
    submitEmail(element, 'person@example.com');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(requestPasswordReset).toHaveBeenCalledOnce();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('result is unknown');
    expect(element.textContent).not.toContain('private provider detail');
    expect(element.querySelector('[role="status"]')).toBeNull();
  });

  it('does not show a recovery result after the session changes', async () => {
    const sessionVersion = signal(0);
    let finish!: () => void;
    const requestPasswordReset = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const fixture = await createFixture({
      requestPasswordReset, sessionVersion, recovery: () => ({ pending: false, error: null }),
    });
    const element = fixture.nativeElement as HTMLElement;
    submitEmail(element, 'person@example.com');
    await vi.waitFor(() => expect(requestPasswordReset).toHaveBeenCalledOnce());
    sessionVersion.set(1);
    finish();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')).toBeNull();
  });

  it('hides an already displayed recovery confirmation when the session changes', async () => {
    const sessionVersion = signal(0);
    const fixture = await createFixture({
      requestPasswordReset: vi.fn().mockResolvedValue(undefined),
      sessionVersion, recovery: () => ({ pending: false, error: null }),
    });
    const element = fixture.nativeElement as HTMLElement;
    submitEmail(element, 'person@example.com');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')).not.toBeNull();
    sessionVersion.set(1);
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')).toBeNull();
  });
});
