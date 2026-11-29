import { describe, expect, it } from 'vitest';
import { getSessionObservationStatus } from './session-observation-status';

describe('getSessionObservationStatus', () => {
  it.each(['initializing', 'error'] as const)(
    'returns %s for observation states',
    (status) => {
      expect(getSessionObservationStatus(status)).toBe(status);
    },
  );

  it.each(['anonymous', 'authenticated'] as const)(
    'returns null for the %s session state',
    (status) => {
      expect(getSessionObservationStatus(status)).toBeNull();
    },
  );
});
