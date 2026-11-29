import { describe, expect, it } from 'vitest';
import type { AuthnStore } from '@tankos/authn';
import { accountActionsPending, sensitiveOperationPending } from './account-actions-pending';

describe('accountActionsPending', () => {
  const actions = [
    'signInState',
    'verification',
    'signOutAction',
    'sessionRefresh',
    'credentialChangeState',
    'accountDeletionState',
  ] as const;

  function storeWithPending(pending?: (typeof actions)[number]): InstanceType<typeof AuthnStore> {
    return Object.fromEntries(actions.map((action) => [
      action,
      () => ({ pending: action === pending, error: null }),
    ])) as unknown as InstanceType<typeof AuthnStore>;
  }

  it('allows actions when none is pending', () => {
    expect(accountActionsPending(storeWithPending())).toBe(false);
  });

  it.each(actions)('blocks actions while %s is pending', (action) => {
    expect(accountActionsPending(storeWithPending(action))).toBe(true);
  });

  it.each(['credentialChangeState', 'accountDeletionState'] as const)(
    'announces sensitive operations while %s is pending',
    (action) => {
      expect(sensitiveOperationPending(storeWithPending(action))).toBe(true);
    },
  );

  it.each(['signInState', 'verification', 'signOutAction', 'sessionRefresh'] as const)(
    'does not announce unrelated pending action %s',
    (action) => {
      expect(sensitiveOperationPending(storeWithPending(action))).toBe(false);
    },
  );
});
