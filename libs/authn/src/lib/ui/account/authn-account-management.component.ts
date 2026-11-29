import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, linkedSignal, signal, viewChild } from '@angular/core';
import { FormField, form, validateStandardSchema } from '@angular/forms/signals';
import { AuthnStore } from '@tankos/authn';
import { AuthnEmailChangeSchema, AuthnEmailPasswordAccountDeletionSchema, AuthnPasswordChangeSchema } from '@tankos/authn/validation';
import { TranslatePipe } from '@ngx-translate/core';
import { validationIdPrefix } from '../validation-ids';
import {
  accountActionsPending,
  sensitiveOperationPending as hasSensitiveOperationPending,
} from '../account-actions-pending';

/** Reusable account credential and deletion controls backed only by AuthnStore. */
@Component({
  selector: 'authn-account-management',
  standalone: true,
  imports: [FormField, TranslatePipe],
  template: `
    @let success = credentialSuccess();
    @if (sensitiveOperationPending()) {
      <p role="status">{{ 'authn.sensitiveOperationPending' | translate }}</p>
    }
    @if (store.identity(); as identity) {
      <div>
        <h2>{{ 'authn.accountSettings' | translate }}</h2>
        <p>{{ 'authn.signedInAs' | translate: { email: identity.email || identity.displayName } }}</p>
        @if (identity.email) {
          <button type="button" [disabled]="accountBusy()" (click)="sendVerification()">{{ 'authn.sendVerification' | translate }}</button>
          @if (verificationSent()) {
            <p role="status">{{ 'authn.verificationRequested' | translate }}</p>
          }
          @if (store.verification().error === 'outcome-unknown') {
            <p role="alert">{{ 'authn.verificationOutcomeUnknown' | translate }}</p>
          }
        }
        <button type="button" [disabled]="accountBusy()" (click)="signOut()">{{ 'authn.signOut' | translate }}</button>
        @if (actionFailed()) {
          <p role="alert">{{ 'authn.actionFailed' | translate }}</p>
        }
        <form (submit)="$event.preventDefault(); updatePassword()">
          @let passwordCurrentInvalid = passwordForm.currentPassword().touched() && passwordForm.currentPassword().invalid();
          @let passwordNewInvalid = passwordForm.newPassword().touched() && passwordForm.newPassword().invalid();
          <h3>{{ 'authn.changePassword' | translate }}</h3>
          <label><span>{{ 'authn.currentPassword' | translate }}</span> <input type="password" autocomplete="current-password" [formField]="passwordForm.currentPassword" [attr.aria-invalid]="passwordCurrentInvalid ? 'true' : null" [attr.aria-describedby]="passwordCurrentInvalid ? validationIds + '-password-current' : null">
            </label>@if (passwordCurrentInvalid) { <span [id]="validationIds + '-password-current'">{{ 'authn.requiredPassword' | translate }}</span> }
          <label><span>{{ 'authn.newPassword' | translate }}</span> <input type="password" autocomplete="new-password" [formField]="passwordForm.newPassword" [attr.aria-invalid]="passwordNewInvalid ? 'true' : null" [attr.aria-describedby]="passwordNewInvalid ? validationIds + '-password-new' : null">
            </label>@if (passwordNewInvalid) { <span [id]="validationIds + '-password-new'">{{ 'authn.requiredNewPassword' | translate }}</span> }
          <button type="submit" [disabled]="accountBusy()">{{ 'authn.updatePassword' | translate }}</button>
        </form>
        <form (submit)="$event.preventDefault(); updateEmail()">
          @let emailCurrentInvalid = emailForm.currentPassword().touched() && emailForm.currentPassword().invalid();
          @let emailNewInvalid = emailForm.newEmail().touched() && emailForm.newEmail().invalid();
          <h3>{{ 'authn.changeEmail' | translate }}</h3>
          <label><span>{{ 'authn.currentPassword' | translate }}</span> <input type="password" autocomplete="current-password" [formField]="emailForm.currentPassword" [attr.aria-invalid]="emailCurrentInvalid ? 'true' : null" [attr.aria-describedby]="emailCurrentInvalid ? validationIds + '-email-current' : null">
            </label>@if (emailCurrentInvalid) { <span [id]="validationIds + '-email-current'">{{ 'authn.requiredPassword' | translate }}</span> }
          <label><span>{{ 'authn.newEmail' | translate }}</span> <input type="email" autocomplete="email" [formField]="emailForm.newEmail" [attr.aria-invalid]="emailNewInvalid ? 'true' : null" [attr.aria-describedby]="emailNewInvalid ? validationIds + '-email-new' : null">
            </label>@if (emailNewInvalid) { <span [id]="validationIds + '-email-new'">{{ 'authn.invalidEmail' | translate }}</span> }
          <button type="submit" [disabled]="accountBusy()">{{ 'authn.requestEmailChange' | translate }}</button>
          <p>{{ 'authn.emailChangeVerification' | translate }}</p>
        </form>
        <p role="status" aria-live="polite">
          @if (success.operation) {
            @if (success.operation === 'password') {
              <span>{{ 'authn.passwordUpdated' | translate }}</span>
            } @else {
              <span>{{ 'authn.emailChangeRequested' | translate }}</span>
            }
          }
        </p>
        @if (store.credentialChangeState().error; as error) { <p role="alert">{{ (error === 'outcome-unknown' ? 'authn.credentialOutcomeUnknown' : 'authn.credentialsError') | translate }}</p> }
        <div>
          <h3>{{ 'authn.deleteAccount' | translate }}</h3>
          @if (!confirmingDelete()) {
            <button #deleteButton type="button" [disabled]="accountBusy()" (click)="openDeleteConfirmation()">{{ 'authn.confirmDelete' | translate }}</button>
          } @else {
            <p>{{ 'authn.deleteWarning' | translate }}</p>
            <form (submit)="$event.preventDefault(); deleteAccount()">
              @let currentInvalid = deleteForm.currentPassword().touched() && deleteForm.currentPassword().invalid();
              <label><span>{{ 'authn.currentPassword' | translate }}</span> <input #deletePassword type="password" autocomplete="current-password" [formField]="deleteForm.currentPassword" [attr.aria-invalid]="currentInvalid ? 'true' : null" [attr.aria-describedby]="currentInvalid ? validationIds + '-delete-current' : null">
                </label>@if (currentInvalid) { <span [id]="validationIds + '-delete-current'">{{ 'authn.requiredPassword' | translate }}</span> }
              <button type="submit" [disabled]="accountBusy()">{{ 'authn.permanentDelete' | translate }}</button>
              <button type="button" [disabled]="store.accountDeletionState().pending" (click)="cancelDeleteConfirmation()">{{ 'authn.cancel' | translate }}</button>
            </form>
          }
          @if (store.accountDeletionState().error; as error) { <p role="alert">{{ (error === 'outcome-unknown' ? 'authn.deleteOutcomeUnknown' : 'authn.deleteError') | translate }}</p> }
        </div>
      </div>
    } @else {
      <div><h2>{{ 'authn.accountSettings' | translate }}</h2><p>{{ 'authn.signInGuidance' | translate }}</p>
        @if (store.accountDeletionState().error === 'outcome-unknown') { <p role="alert">{{ 'authn.deleteOutcomeUnknown' | translate }}</p> }
        @if (store.credentialChangeState().error === 'outcome-unknown') { <p role="alert">{{ 'authn.credentialOutcomeUnknown' | translate }}</p> }
      </div>
    }
  `,
})
export class AuthnAccountManagementComponent {
  protected readonly validationIds = validationIdPrefix();
  private readonly injector = inject(Injector);
  private readonly deleteButton = viewChild<ElementRef<HTMLButtonElement>>('deleteButton');
  private readonly deletePassword = viewChild<ElementRef<HTMLInputElement>>('deletePassword');
  /** Shared provider-neutral authentication API. */
  protected readonly store = inject(AuthnStore);
  protected readonly accountBusy = computed(() => accountActionsPending(this.store));
  /** Whether to announce a credential change or deletion that is still pending. */
  protected sensitiveOperationPending(): boolean {
    return hasSensitiveOperationPending(this.store);
  }
  /** Local password form model. */
  protected readonly passwordModel = signal({ currentPassword: '', newPassword: '' });
  /** Signal form for password updates. */
  protected readonly passwordForm = form(this.passwordModel, (path) => validateStandardSchema(path, AuthnPasswordChangeSchema));
  /** Local email form model. */
  protected readonly emailModel = signal({ currentPassword: '', newEmail: '' });
  /** Signal form for verified email changes. */
  protected readonly emailForm = form(this.emailModel, (path) => validateStandardSchema(path, AuthnEmailChangeSchema));
  /** Local deletion reauthentication model. */
  protected readonly deleteModel = signal({ currentPassword: '' });
  /** Signal form for deletion confirmation. */
  protected readonly deleteForm = form(this.deleteModel, (path) => validateStandardSchema(path, AuthnEmailPasswordAccountDeletionSchema));
  /** Whether the deliberate deletion confirmation flow is open. */
  protected readonly confirmingDelete = signal(false);
  /** Whether this component's most recent verification request succeeded. */
  protected readonly verificationSent = signal(false);
  /** Whether this component's most recent session action failed. */
  protected readonly actionFailed = signal(false);
  /** Most recent successful credential operation, reset when the signed-in identity changes. */
  protected readonly credentialSuccess = linkedSignal({
    source: () => ({ version: this.store.sessionVersion(), id: this.store.identity()?.id }),
    computation: (): { operation: 'password' | 'email' | null } => ({ operation: null }),
  });

  constructor() {
    effect(() => {
      this.store.sessionVersion();
      this.passwordModel.set({ currentPassword: '', newPassword: '' });
      this.emailModel.set({ currentPassword: '', newEmail: '' });
      this.deleteModel.set({ currentPassword: '' });
      this.confirmingDelete.set(false);
      this.verificationSent.set(false);
      this.actionFailed.set(false);
    });
  }

  /** Opens the confirmation and moves focus to its password field after rendering. */
  protected openDeleteConfirmation(): void {
    this.confirmingDelete.set(true);
    afterNextRender(() => this.deletePassword()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Cancels deletion, clears the password and restores focus to the initiating button. */
  protected cancelDeleteConfirmation(): void {
    if (this.store.accountDeletionState().pending) return;
    this.deleteModel.set({ currentPassword: '' });
    this.confirmingDelete.set(false);
    afterNextRender(() => this.deleteButton()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Requests an email verification message without assuming verification succeeded. */
  protected async sendVerification(): Promise<void> {
    const version = this.store.sessionVersion();
    this.verificationSent.set(false);
    this.actionFailed.set(false);
    try {
      await this.store.sendVerificationEmail();
      if (this.isCurrentSession(version)) this.verificationSent.set(true);
    } catch {
      if (this.isCurrentSession(version) && this.store.verification().error !== 'outcome-unknown') this.actionFailed.set(true);
    }
  }

  /** Requests sign-out; session state remains controlled by the observer. */
  protected async signOut(): Promise<void> {
    const version = this.store.sessionVersion();
    this.actionFailed.set(false);
    this.verificationSent.set(false);
    this.credentialSuccess.set({ operation: null });
    try {
      await this.store.signOut();
    } catch {
      if (this.isCurrentSession(version)) this.actionFailed.set(true);
    }
  }

  /** Submits the untrusted password form to the store for validation and execution. */
  protected async updatePassword(): Promise<void> {
    this.passwordForm().markAsTouched();
    if (this.passwordForm().invalid()) return;
    await this.updateCredential(
      'password',
      () => this.store.changePassword(this.passwordModel()),
      () => this.passwordModel.set({ currentPassword: '', newPassword: '' }),
    );
  }
  /** Requests a verified email change through the store. */
  protected async updateEmail(): Promise<void> {
    this.emailForm().markAsTouched();
    if (this.emailForm().invalid()) return;
    await this.updateCredential(
      'email',
      () => this.store.changeEmail(this.emailModel()),
      () => this.emailModel.set({ currentPassword: '', newEmail: '' }),
    );
  }

  private async updateCredential(
    operation: 'password' | 'email',
    update: () => Promise<void>,
    clear: () => void,
  ): Promise<void> {
    if (this.store.credentialChangeState().pending) return;
    const identityId = this.store.identity()?.id;
    const version = this.store.sessionVersion();
    const attempt = { operation: null } as const;
    this.credentialSuccess.set(attempt);
    try {
      await update();
      if (this.isCurrentSession(version) && identityId && this.store.identity()?.id === identityId && this.credentialSuccess() === attempt) {
        clear();
        this.credentialSuccess.set({ operation });
      }
    } catch {
      // The store exposes the failure to the template.
    }
  }
  /** Reauthenticates and requests account deletion through the store. */
  protected async deleteAccount(): Promise<void> {
    this.deleteForm().markAsTouched();
    if (this.deleteForm().invalid()) return;
    const version = this.store.sessionVersion();
    try {
      await this.store.deleteAccount(this.deleteModel());
    } catch {
      // The store exposes the failure to the template.
    } finally {
      if (this.isCurrentSession(version)) this.deleteModel.set({ currentPassword: '' });
    }
  }

  private isCurrentSession(version: number): boolean {
    return this.store.sessionVersion() === version;
  }
}
