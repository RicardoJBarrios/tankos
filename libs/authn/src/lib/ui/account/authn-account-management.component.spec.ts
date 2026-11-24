import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthnStore } from '../../store/authn.store';
import { AuthnAccountManagementComponent } from './authn-account-management.component';

describe('AuthnAccountManagementComponent', () => {
  it('shows sign-in guidance when anonymous', async () => {
    await TestBed.configureTestingModule({ imports: [AuthnAccountManagementComponent], providers: [{
      provide: AuthnStore,
      useValue: { identity: () => null, credentialChangeState: () => ({ pending: false, error: null }), accountDeletionState: () => ({ pending: false, error: null }) },
    }] }).compileComponents();
    const fixture = TestBed.createComponent(AuthnAccountManagementComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Please sign in');
  });

  it('opens an explicit deletion confirmation before permitting submission', async () => {
    const store = { identity: () => ({ email: 'a@example.com' }), credentialChangeState: () => ({ pending: false, error: null }), accountDeletionState: () => ({ pending: false, error: null }), changePassword: vi.fn(), changeEmail: vi.fn(), deleteAccount: vi.fn() };
    await TestBed.configureTestingModule({ imports: [AuthnAccountManagementComponent], providers: [{ provide: AuthnStore, useValue: store }] }).compileComponents();
    const fixture = TestBed.createComponent(AuthnAccountManagementComponent);
    fixture.detectChanges();
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((candidate) => candidate.textContent?.includes('Delete account'))!;
    button.click();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('This permanently deletes your account');
    expect(store.deleteAccount).not.toHaveBeenCalled();
  });
});
