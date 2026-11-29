import { provideTranslateLoader, provideTranslateService, TranslateLoader } from '@ngx-translate/core';
import { of } from 'rxjs';
import english from './i18n/en';

class TestTranslationLoader extends TranslateLoader {
  override getTranslation() {
    return of({ authn: english });
  }
}

export const testTranslations = provideTranslateService({
  lang: 'en',
  loader: provideTranslateLoader(TestTranslationLoader),
});
