import type { AuthnStore } from '@tankos/authn';

/** Whether a sign-in or account action prevents another account action. */
export function accountActionsPending(store: InstanceType<typeof AuthnStore>): boolean {
  return store.signInState().pending || store.verification().pending ||
    store.signOutAction().pending || store.sessionRefresh().pending ||
    sensitiveOperationPending(store);
}

/**
 * Whether a credential change or deletion is still pending and needs an
 * accessible announcement.
 */
export function sensitiveOperationPending(
  store: Pick<
    InstanceType<typeof AuthnStore>,
    'credentialChangeState' | 'accountDeletionState'
  >,
): boolean {
  return store.credentialChangeState().pending || store.accountDeletionState().pending;
}
