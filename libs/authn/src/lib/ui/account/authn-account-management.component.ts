import { Component, inject, signal } from '@angular/core';
import { FormField, form } from '@angular/forms/signals';
import { AuthnStore } from '../../store/authn.store';

/** Reusable account credential and deletion controls backed only by AuthnStore. */
@Component({
  selector: 'authn-account-management',
  standalone: true,
  imports: [FormField],
  template: `
    @if (store.identity(); as identity) {
      <section aria-labelledby="account-heading">
        <h2 id="account-heading">Account settings</h2>
        <p>Signed in as {{ identity.email }}.</p>
        <form (submit)="$event.preventDefault(); updatePassword()">
          <h3>Change password</h3>
          <label>Current password <input type="password" autocomplete="current-password" [formField]="passwordForm.currentPassword"></label>
          <label>New password <input type="password" autocomplete="new-password" [formField]="passwordForm.newPassword"></label>
          <button type="submit" [disabled]="store.credentialChangeState().pending">Update password</button>
        </form>
        <form (submit)="$event.preventDefault(); updateEmail()">
          <h3>Change email</h3>
          <label>Current password <input type="password" autocomplete="current-password" [formField]="emailForm.currentPassword"></label>
          <label>New email <input type="email" autocomplete="email" [formField]="emailForm.newEmail"></label>
          <button type="submit" [disabled]="store.credentialChangeState().pending">Request email change</button>
          <p>Email changes require verification.</p>
        </form>
        @if (store.credentialChangeState().error) { <p role="alert">Could not update credentials. Please check your details and try again.</p> }
        <section aria-labelledby="delete-heading">
          <h3 id="delete-heading">Delete account</h3>
          @if (!confirmingDelete()) {
            <button type="button" (click)="confirmingDelete.set(true)">Delete account…</button>
          } @else {
            <p>This permanently deletes your account. This cannot be undone.</p>
            <form (submit)="$event.preventDefault(); deleteAccount()">
              <label>Current password <input type="password" autocomplete="current-password" [formField]="deleteForm.currentPassword"></label>
              <button type="submit" [disabled]="store.accountDeletionState().pending">Permanently delete account</button>
              <button type="button" (click)="confirmingDelete.set(false)">Cancel</button>
            </form>
          }
          @if (store.accountDeletionState().error) { <p role="alert">Could not delete account. Please check your password and try again.</p> }
        </section>
      </section>
    } @else {
      <section aria-labelledby="account-heading"><h2 id="account-heading">Account settings</h2><p>Please sign in to manage your account.</p></section>
    }
  `,
})
export class AuthnAccountManagementComponent {
  /** Shared authentication API; the component never accesses Firebase directly. */
  protected readonly store = inject(AuthnStore);
  /** Local password form model. */
  protected readonly passwordModel = signal({ currentPassword: '', newPassword: '' });
  /** Signal form for password updates. */
  protected readonly passwordForm = form(this.passwordModel);
  /** Local email form model. */
  protected readonly emailModel = signal({ currentPassword: '', newEmail: '' });
  /** Signal form for verified email changes. */
  protected readonly emailForm = form(this.emailModel);
  /** Local deletion reauthentication model. */
  protected readonly deleteModel = signal({ currentPassword: '' });
  /** Signal form for deletion confirmation. */
  protected readonly deleteForm = form(this.deleteModel);
  /** Whether the deliberate deletion confirmation flow is open. */
  protected readonly confirmingDelete = signal(false);

  /** Submits the untrusted password form to the store for validation and execution. */
  protected async updatePassword(): Promise<void> {
    await this.store.changePassword(this.passwordModel());
    this.passwordModel.set({ currentPassword: '', newPassword: '' });
  }
  /** Requests a verified email change through the store. */
  protected async updateEmail(): Promise<void> {
    await this.store.changeEmail(this.emailModel());
    this.emailModel.set({ currentPassword: '', newEmail: '' });
  }
  /** Reauthenticates and requests account deletion through the store. */
  protected async deleteAccount(): Promise<void> {
    await this.store.deleteAccount(this.deleteModel());
  }
}
