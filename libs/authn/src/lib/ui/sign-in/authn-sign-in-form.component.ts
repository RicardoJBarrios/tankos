import { Component, inject, signal } from '@angular/core';
import {
  FormField,
  form,
  submit,
  validateStandardSchema,
} from '@angular/forms/signals';
import { AuthnStore } from '../../store/authn.store';

/** Reusable accessible email/password sign-in form backed only by `AuthnStore`. */
@Component({
  selector: 'authn-sign-in-form',
  standalone: true,
  imports: [FormField],
  template: `
      <form (submit)="submit(); $event.preventDefault()">
        <label for="email">Email</label>
        <input id="email" type="email" autocomplete="username"
          [formField]="credentialsForm.email" />
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="current-password"
          [formField]="credentialsForm.password" />
        <button
          type="submit"
          [disabled]="credentialsForm().invalid() || store.signInState().pending"
        >
          Sign in
        </button>
        @if (store.signInState().error) {
          <p role="alert">Sign-in failed. Check your email and password and try again.</p>
        }
    </form>
  `,
})
export class AuthnSignInFormComponent {
  /** Authentication state and sign-in action used by this form. */
  protected readonly store = inject(AuthnStore);
  /** Editable email and password model submitted to the store. */
  protected readonly credentials = signal({ email: '', password: '' });
  /** Validated form model for email/password credentials. */
  protected readonly credentialsForm = form(this.credentials, (schema) => {
    validateStandardSchema(schema, this.store.signInSchema);
  });

  /** Submits the native form through the authentication store only. */
  protected submit(): void {
    submit(this.credentialsForm, async () => {
      await this.store.signIn(this.credentials()).catch(() => undefined);
    });
  }
}
