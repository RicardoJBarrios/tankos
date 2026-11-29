import { TestBed } from '@angular/core/testing';
import { DOCUMENT } from '@angular/common';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { App } from './app';
import { NxWelcome } from './nx-welcome';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App, NxWelcome],
      providers: [provideTranslateService()],
    }).compileComponents();
  });

  it('should render title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain(
      'Welcome tankos',
    );
  });

  it('keeps welcome summary styles from leaking onto host content', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    fixture.detectChanges();
    const internalSummary = fixture.nativeElement.querySelector('summary') as HTMLElement;
    const externalDetails = document.createElement('details');
    externalDetails.innerHTML = '<summary>Host content</summary>';
    document.body.append(externalDetails);

    try {
      const externalSummary = externalDetails.querySelector('summary') as HTMLElement;
      expect(getComputedStyle(internalSummary).fontWeight).toBe('400');
      expect(getComputedStyle(externalSummary).fontWeight).not.toBe('400');
    } finally {
      externalDetails.remove();
      fixture.destroy();
    }
  });

  it('keeps the document language in sync with the active translation language', async () => {
    const fixture = TestBed.createComponent(App);
    const document = TestBed.inject(DOCUMENT);
    const previous = document.documentElement.lang;
    try {
      fixture.detectChanges();
      await firstValueFrom(TestBed.inject(TranslateService).use('es'));
      fixture.detectChanges();
      expect(document.documentElement.lang).toBe('es');
      await firstValueFrom(TestBed.inject(TranslateService).use('en'));
      fixture.detectChanges();
      expect(document.documentElement.lang).toBe('en');
    } finally {
      document.documentElement.lang = previous;
    }
  });

  it('ignores language-change events without a select target', async () => {
    const fixture = TestBed.createComponent(App);
    const translations = TestBed.inject(TranslateService);
    const app = fixture.componentInstance as unknown as {
      changeLanguage: (event: Event) => void;
    };
    const currentLanguage = translations.currentLang();

    expect(() => app.changeLanguage(new Event('change'))).not.toThrow();
    expect(translations.currentLang()).toBe(currentLanguage);

    fixture.destroy();
  });
});
