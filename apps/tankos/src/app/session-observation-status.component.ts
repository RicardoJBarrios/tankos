import { Component, inject, input } from '@angular/core';
import { AuthnStore } from '@tankos/authn';
import { TranslatePipe } from '@ngx-translate/core';

/** Renders the shared loading or retryable session-observation status. */
@Component({
  selector: 'app-session-observation-status',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    @if (status() === 'initializing') {
      <p role="status">{{ 'tankos.sessionLoading' | translate }}</p>
    } @else {
      <p role="alert">{{ 'tankos.sessionError' | translate }}</p>
      <button type="button" (click)="store.retrySessionObservation()">
        {{ 'tankos.retrySession' | translate }}
      </button>
    }
  `,
})
export class SessionObservationStatusComponent {
  protected readonly store = inject(AuthnStore);
  /** Session observation state whose feedback should be displayed. */
  readonly status = input.required<'initializing' | 'error'>();
}
