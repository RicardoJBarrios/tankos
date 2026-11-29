import type { AuthnSession } from '@tankos/authn';

/** Session states that render shared observation feedback instead of page content. */
export type SessionObservationStatus = 'initializing' | 'error';

/**
 * Returns whether a session state should render observation feedback.
 *
 * @param status Current provider-neutral session status.
 * @returns The observation status, or `null` when normal page content should render.
 */
export function getSessionObservationStatus(
  status: AuthnSession['status'],
): SessionObservationStatus | null {
  return status === 'initializing' || status === 'error' ? status : null;
}
