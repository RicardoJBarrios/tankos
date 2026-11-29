import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateLoader, TranslateService } from '@ngx-translate/core';
import { AuthnStore } from '@tankos/authn';
import { AuthnSignInFormComponent, provideAuthnTranslations } from '@tankos/authn/ui';
import { filter, firstValueFrom, take } from 'rxjs';
import { describe, expect, it } from 'vitest';
import english from './i18n/en';
import spanish from './i18n/es';

@Component({
  imports: [AuthnSignInFormComponent],
  providers: [provideAuthnTranslations({ es: { signIn: 'Acceder' } })],
  template: '<authn-sign-in-form />',
})
class TestHost {}

@Component({
  providers: [provideAuthnTranslations()],
  template: '',
})
class HostWithoutOverrides {}

@Component({
  providers: [provideAuthnTranslations({ fr: { signIn: 'Se connecter' } })],
  template: '',
})
class HostWithFrenchOverride {}

function parameters(message: string): string[] {
  return [...message.matchAll(/{{\s*([^{}]+?)\s*}}/g)]
    .map((match) => match[1].trim()).sort();
}

describe('authentication translations', () => {
  it.each([
    { host: HostWithoutOverrides, expected: { authn: {} } },
    { host: HostWithFrenchOverride, expected: { authn: { signIn: 'Se connecter' } } },
  ])('loads a non-bundled language with the host overrides available', async ({ host, expected }) => {
    TestBed.configureTestingModule({
      imports: [host],
      providers: [provideTranslateService({ lang: 'en', fallbackLang: 'en' })],
    });
    const fixture = TestBed.createComponent(host);
    const loader = fixture.debugElement.injector.get(TranslateLoader);

    await expect(firstValueFrom(loader.getTranslation('fr'))).resolves.toEqual(expected);
  });

  it('keeps both catalogs complete with matching interpolation parameters', () => {
    expect(Object.keys(spanish).sort()).toEqual(Object.keys(english).sort());
    for (const key of Object.keys(english) as (keyof typeof english)[]) {
      expect(english[key].trim(), key).not.toBe('');
      expect(spanish[key].trim(), key).not.toBe('');
      expect(parameters(spanish[key]), key).toEqual(parameters(english[key]));
    }
  });

  it('applies host overrides while switching languages without losing form state', async () => {
    await TestBed.configureTestingModule({
      imports: [TestHost],
      providers: [
        provideTranslateService({ lang: 'en', fallbackLang: 'en' }),
        { provide: AuthnStore, useValue: { sessionVersion: () => 0, signInState: () => ({ pending: false, error: null }), credentialChangeState: () => ({ pending: false, error: null }), accountDeletionState: () => ({ pending: false, error: null }) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const email = element.querySelector<HTMLInputElement>('input[type=email]')!;
    email.value = 'person@example.com';
    email.dispatchEvent(new Event('input'));
    // The root language switch starts the child loader, but does not await it.
    const child = fixture.debugElement.injector.get(TranslateService);
    const spanishLoaded = firstValueFrom(child.onTranslationChange.pipe(
      filter((event) => event.lang === 'es'),
      take(1),
    ));
    await firstValueFrom(TestBed.inject(TranslateService).use('es'));
    await spanishLoaded;
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.textContent).toContain('Correo electrónico');
    expect(element.querySelector('button')?.textContent).toContain('Acceder');
    expect(email.value).toBe('person@example.com');
  });
});
