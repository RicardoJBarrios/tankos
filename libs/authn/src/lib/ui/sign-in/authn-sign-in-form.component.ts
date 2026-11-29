import { Component, computed, effect, inject, signal } from '@angular/core';
import {
  FormField,
  form,
  submit,
  validateStandardSchema,
} from '@angular/forms/signals';
import { AuthnStore } from '@tankos/authn';
import { AuthnEmailPasswordCredentialsSchema } from '@tankos/authn/validation';
import { TranslatePipe } from '@ngx-translate/core';
import { validationIdPrefix } from '../validation-ids';
import {
  accountActionsPending,
  sensitiveOperationPending as hasSensitiveOperationPending,
} from '../account-actions-pending';

/** Reusable accessible email/password sign-in form backed only by `AuthnStore`. */
@Component({
  selector: 'authn-sign-in-form',
  standalone: true,
  imports: [FormField, TranslatePipe],
  template: `
      @if (sensitiveOperationPending()) {
        <p role="status">{{ 'authn.sensitiveOperationPending' | translate }}</p>
      }
      @if (store.accountDeletionState().error === 'outcome-unknown') {
        <p role="alert">{{ 'authn.deleteOutcomeUnknown' | translate }}</p>
      }
      @if (store.credentialChangeState().error === 'outcome-unknown') {
        <p role="alert">{{ 'authn.credentialOutcomeUnknown' | translate }}</p>
      }
      <form (submit)="submit(); $event.preventDefault()">
        @let emailInvalid = credentialsForm.email().touched() && credentialsForm.email().invalid();
        @let passwordInvalid = credentialsForm.password().touched() && credentialsForm.password().invalid();
        <label><span>{{ 'authn.email' | translate }}</span>
          <input type="email" autocomplete="username" [formField]="credentialsForm.email"
            [attr.aria-invalid]="emailInvalid ? 'true' : null"
            [attr.aria-describedby]="emailInvalid ? validationIds + '-email' : null" />
        </label>
          @if (emailInvalid) {
            <span [id]="validationIds + '-email'">{{ 'authn.invalidEmail' | translate }}</span>
          }
        <label><span>{{ 'authn.password' | translate }}</span>
          <input type="password" autocomplete="current-password" [formField]="credentialsForm.password"
            [attr.aria-invalid]="passwordInvalid ? 'true' : null"
            [attr.aria-describedby]="passwordInvalid ? validationIds + '-password' : null" />
        </label>
          @if (passwordInvalid) {
            <span [id]="validationIds + '-password'">{{ 'authn.requiredPassword' | translate }}</span>
          }
        <button
          type="submit"
          [disabled]="credentialsForm().invalid() || accountBusy()"
        >
          {{ 'authn.signIn' | translate }}
        </button>
        @if (store.signInState().error) {
          <p role="alert">{{ (store.signInState().error === 'outcome-unknown' ? 'authn.signInOutcomeUnknown' : 'authn.signInFailed') | translate }}</p>
        }
    </form>
  `,
})
export class AuthnSignInFormComponent {
  protected readonly validationIds = validationIdPrefix();
  /** Authentication state and sign-in action used by this form. */
  protected readonly store = inject(AuthnStore);
  protected readonly accountBusy = computed(() => accountActionsPending(this.store));
  /** Whether to announce a credential change or deletion that is still pending. */
  protected sensitiveOperationPending(): boolean {
    return hasSensitiveOperationPending(this.store);
  }
  /** Editable email and password model submitted to the store. */
  protected readonly credentials = signal({ email: '', password: '' });
  /** Validated form model for email/password credentials. */
  protected readonly credentialsForm = form(this.credentials, (schema) => {
    validateStandardSchema(schema, AuthnEmailPasswordCredentialsSchema);
  });

  constructor() {
    effect(() => {
      this.store.sessionVersion();
      this.credentialsForm.password().reset('');
    });
  }

  /** Submits the native form through the authentication store only. */
  protected submit(): void {
    submit(this.credentialsForm, async () => {
      const submitted = this.credentials();
      try {
        await this.store.signIn(submitted);
      } catch {
        // The store exposes a neutral error to the template.
      } finally {
        if (this.credentials().password === submitted.password) this.credentialsForm.password().reset('');
      }
    });
  }
}
