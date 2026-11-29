import { Component, inject, linkedSignal } from '@angular/core';
import { AuthnStore } from '@tankos/authn';
import { TranslatePipe } from '@ngx-translate/core';
import { accountActionsPending, AuthnAccountManagementComponent, provideAuthnTranslations } from '@tankos/authn/ui';
import { SessionObservationStatusComponent } from '../session-observation-status.component';
import { getSessionObservationStatus } from '../session-observation-status';

/** App-owned account page composed from the reusable authn controls. */
@Component({
  selector: 'app-account-page',
  standalone: true,
  imports: [AuthnAccountManagementComponent, SessionObservationStatusComponent, TranslatePipe],
  providers: [provideAuthnTranslations()],
  template: `<main><h1>{{ 'tankos.account' | translate }}</h1>
    @let session = store.session();
    @let observationStatus = getSessionObservationStatus(session.status);
    @if (observationStatus !== null) {
      <app-session-observation-status [status]="observationStatus" />
    } @else {
      @if (store.identity()) {
        <button type="button" [disabled]="accountActionsPending(store)" (click)="refreshSession()">{{ 'tankos.refreshSession' | translate }}</button>
        @if (refreshFailed()) { <p role="alert">{{ 'tankos.refreshFailed' | translate }}</p> }
      }
      <authn-account-management />
    }
  </main>`,
})
export class AccountPage {
  protected readonly store = inject(AuthnStore);
  protected readonly getSessionObservationStatus = getSessionObservationStatus;
  /** Shared predicate covering every sign-in and account operation in progress. */
  protected readonly accountActionsPending = accountActionsPending;
  protected readonly refreshFailed = linkedSignal({ source: () => this.store.sessionVersion(), computation: () => false });

  protected async refreshSession(): Promise<void> {
    const version = this.store.sessionVersion();
    this.refreshFailed.set(false);
    try {
      await this.store.refreshSession();
    } catch {
      if (this.store.sessionVersion() === version) this.refreshFailed.set(true);
    }
  }
}
