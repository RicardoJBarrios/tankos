import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, submit, validateStandardSchema } from '@angular/forms/signals';
import { z } from 'zod/mini';
import { AuthnStore } from '@tankos/authn';
import { AuthnEmailAddressSchema } from '@tankos/authn/validation';
import { TranslatePipe } from '@ngx-translate/core';
import { validationIdPrefix } from '../validation-ids';

const RecoverySchema = z.object({ email: AuthnEmailAddressSchema });

/** Reusable password recovery form backed by the authentication store. */
@Component({
  selector: 'authn-recovery-form',
  imports: [FormField, TranslatePipe],
  template: `
    <form (submit)="$event.preventDefault(); recover()">
      @let emailInvalid = recoveryForm.email().touched() && recoveryForm.email().invalid();
      <label><span>{{ 'authn.email' | translate }}</span>
        <input type="email" autocomplete="email" [formField]="recoveryForm.email"
          [attr.aria-invalid]="emailInvalid ? 'true' : null"
          [attr.aria-describedby]="emailInvalid ? validationIds + '-email' : null" />
      </label>
        @if (emailInvalid) {
          <span [id]="validationIds + '-email'">{{ 'authn.invalidEmail' | translate }}</span>
        }
      <button type="submit" [disabled]="recoveryForm().invalid() || store.recovery().pending">{{ 'authn.sendRecovery' | translate }}</button>
      @if (store.recovery().error) {
        <p role="alert">{{ (store.recovery().error === 'outcome-unknown' ? 'authn.recoveryOutcomeUnknown' : 'authn.recoveryError') | translate }}</p>
      }
      @if (completed()) {
        <p role="status">{{ 'authn.recoverySent' | translate }}</p>
      }
    </form>
  `,
})
export class AuthnRecoveryFormComponent {
  protected readonly validationIds = validationIdPrefix();
  protected readonly store = inject(AuthnStore);
  protected readonly model = signal({ email: '' });
  protected readonly completedVersion = signal<number | null>(null);
  protected readonly completed = computed(() => this.completedVersion() === this.store.sessionVersion());
  protected readonly recoveryForm = form(this.model, (schema) => {
    validateStandardSchema(schema, RecoverySchema);
  });

  protected recover(): void {
    this.completedVersion.set(null);
    const version = this.store.sessionVersion();
    void submit(this.recoveryForm, async () => {
      try {
        await this.store.requestPasswordReset(this.model().email);
        if (this.store.sessionVersion() === version) this.completedVersion.set(version);
      } catch {
        // The store exposes a provider-neutral failure for the form.
      }
    });
  }
}
