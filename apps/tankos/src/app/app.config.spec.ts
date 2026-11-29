import { TestBed } from '@angular/core/testing';
import { TranslateLoader } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { appConfig } from './app.config';

describe('host translation catalogs', () => {
  it('falls back to English for an unsupported language', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const loader = TestBed.inject(TranslateLoader);

    await expect(firstValueFrom(loader.getTranslation('fr'))).resolves.toMatchObject({
      tankos: {
        signIn: 'Sign in',
        recovery: 'Recover password',
      },
    });
  });

  it.each([
    { lang: 'en', expectedSignIn: 'Sign in' },
    { lang: 'es', expectedSignIn: 'Iniciar sesión' },
  ])('loads the $lang host catalog', async ({ lang, expectedSignIn }) => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const loader = TestBed.inject(TranslateLoader);

    await expect(
      firstValueFrom(loader.getTranslation(lang)),
    ).resolves.toMatchObject({
      tankos: { signIn: expectedSignIn },
    });
  });

  it('provide the same nonempty keys and interpolation parameters in English and Spanish', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const loader = TestBed.inject(TranslateLoader);
    const english = (await firstValueFrom(loader.getTranslation('en')))['tankos'] as Record<string, string>;
    const spanish = (await firstValueFrom(loader.getTranslation('es')))['tankos'] as Record<string, string>;
    expect(Object.keys(spanish).sort()).toEqual(Object.keys(english).sort());
    const parameters = (message: string) =>
      [...message.matchAll(/{{\s*([^{}]+?)\s*}}/g)].map((match) => match[1].trim()).sort();
    for (const key of Object.keys(english)) {
      expect(english[key].trim()).not.toBe('');
      expect(spanish[key].trim()).not.toBe('');
      expect(parameters(spanish[key])).toEqual(parameters(english[key]));
    }
  });
});
