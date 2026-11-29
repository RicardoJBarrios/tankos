/**
 * Runs an action and its cleanup, preserving both failures when necessary.
 *
 * @param action Operation to run before cleanup.
 * @param cleanup Cleanup to run after either outcome.
 * @param combinedErrorMessage Message used when both operations fail.
 * @returns The action result after successful cleanup.
 */
export async function runWithCleanup<T>(
  action: () => Promise<T>,
  cleanup: () => Promise<void>,
  combinedErrorMessage: string,
): Promise<T> {
  let result: T;
  try {
    result = await action();
  } catch (actionError) {
    try {
      await cleanup();
    } catch (cleanupError) {
      throw new AggregateError([actionError, cleanupError], combinedErrorMessage);
    }
    throw actionError;
  }
  await cleanup();
  return result;
}
