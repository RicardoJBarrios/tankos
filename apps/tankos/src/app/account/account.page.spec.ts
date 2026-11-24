import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AccountPage } from './account.page';
import { AuthnStore } from '@tankos/authn';

describe('AccountPage', () => {
  it('composes the public account-management component', async () => {
    await TestBed.configureTestingModule({ imports: [AccountPage], providers: [{ provide: AuthnStore, useValue: {
      identity: () => null,
      credentialChangeState: () => ({ pending: false, error: null }),
      accountDeletionState: () => ({ pending: false, error: null }),
    } }] }).compileComponents();
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('authn-account-management')).not.toBeNull();
  });
});
