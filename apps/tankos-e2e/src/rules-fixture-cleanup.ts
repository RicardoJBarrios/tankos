import { runWithCleanup } from './run-with-cleanup';

/**
 * Removes a rules-test fixture and always closes its environment.
 *
 * @param removeFixture Deletes and verifies the fixture.
 * @param cleanup Closes the test environment.
 * @throws Both errors in an AggregateError when both operations fail.
 */
export async function cleanupRulesFixture(
  removeFixture: () => Promise<void>,
  cleanup: () => Promise<void>,
): Promise<void> {
  await runWithCleanup(removeFixture, cleanup, 'Fixture removal and environment cleanup both failed');
}
