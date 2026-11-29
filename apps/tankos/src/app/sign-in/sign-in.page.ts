import { Component, inject } from '@angular/core';
import { AuthnStore } from '@tankos/authn';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthnSignInFormComponent, AuthnRecoveryFormComponent, provideAuthnTranslations } from '@tankos/authn/ui';
import { SessionObservationStatusComponent } from '../session-observation-status.component';
import { getSessionObservationStatus } from '../session-observation-status';

/** Host-owned sign-in route composed from the reusable authentication form. */
@Component({
  selector: 'app-sign-in-page',
  standalone: true,
  imports: [AuthnSignInFormComponent, AuthnRecoveryFormComponent, SessionObservationStatusComponent, TranslatePipe, RouterLink],
  providers: [provideAuthnTranslations()],
  template: `<main>
    <h1>{{ 'tankos.signIn' | translate }}</h1>
    @let session = store.session();
    @let observationStatus = getSessionObservationStatus(session.status);
    @if (observationStatus !== null) {
      <app-session-observation-status [status]="observationStatus" />
    } @else {
      @switch (session.status) {
        @case ('authenticated') {
          <p role="status">{{ 'tankos.signedIn' | translate }}</p>
          <a routerLink="/account">{{ 'tankos.continueToAccount' | translate }}</a>
        }
        @default {
          <authn-sign-in-form />
          <section aria-labelledby="recovery-heading"><h2 id="recovery-heading">{{ 'tankos.recovery' | translate }}</h2><authn-recovery-form /></section>
        }
      }
    }
  </main>`,
})
export class SignInPage {
  protected readonly store = inject(AuthnStore);
  protected readonly getSessionObservationStatus = getSessionObservationStatus;
}
