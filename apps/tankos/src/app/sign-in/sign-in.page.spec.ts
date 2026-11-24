import { TestBed } from '@angular/core/testing';
import { AuthnStore } from '@tankos/authn';
import { describe, expect, it, vi } from 'vitest';
import { SignInPage } from './sign-in.page';

describe('SignInPage', () => {
  it('composes the exported reusable authentication form', async () => {
    await TestBed.configureTestingModule({
      imports: [SignInPage],
      providers: [{
        provide: AuthnStore,
        useValue: {
          signIn: vi.fn(),
          signInState: () => ({ pending: false, error: null }),
          signInSchema: { '~standard': { validate: vi.fn(({ value }) => ({ value })) } },
        },
      }],
    }).compileComponents();
    const fixture = TestBed.createComponent(SignInPage);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Sign in');
    expect(fixture.nativeElement.querySelector('authn-sign-in-form')).not.toBeNull();
  });
});
