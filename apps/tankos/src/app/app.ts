import { DOCUMENT } from '@angular/common';
import { Component, effect, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { NxWelcome } from './nx-welcome';

@Component({
  imports: [NxWelcome, RouterModule, TranslatePipe],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected title = 'tankos';
  protected readonly translations = inject(TranslateService);

  constructor() {
    const document = inject(DOCUMENT);
    effect(() => {
      document.documentElement.lang = this.translations.currentLang() ?? 'en';
    });
  }

  protected changeLanguage(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return;

    const language = event.target.value;
    if (language === 'en' || language === 'es') {
      this.translations.use(language).subscribe();
    }
  }
}
