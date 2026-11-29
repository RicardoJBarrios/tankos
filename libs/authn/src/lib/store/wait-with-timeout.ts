/** Result of waiting for an operation, without implying its cancellation. */
export type WaitResult<T> =
  | { readonly status: 'completed'; readonly value: T }
  | { readonly status: 'timed-out' };

/**
 * Waits for an existing promise for at most the specified duration.
 *
 * A timeout does not cancel the promise. Callers remain responsible for
 * tracking its eventual settlement and preventing conflicting operations.
 * Rejections before the timeout and errors thrown by `onTimeout` are propagated unchanged.
 * An invalid timeout rejects the wait, but still observes the existing operation.
 *
 * @param operation The already-started operation.
 * @param timeoutMs Maximum wait in milliseconds, a positive finite integer.
 * @param onTimeout Called when the deadline elapses, before reporting it.
 * @returns The operation's value or a timeout result.
 */
export async function waitWithTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  onTimeout: () => void = () => undefined,
): Promise<WaitResult<T>> {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
    void operation.catch(() => undefined);
    throw new RangeError('timeoutMs must be a positive integer within the timer range');
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation.then((value): WaitResult<T> => ({ status: 'completed', value })),
      new Promise<WaitResult<T>>((resolve, reject) => {
        timer = setTimeout(() => {
          try {
            onTimeout();
            resolve({ status: 'timed-out' });
          } catch (error) {
            reject(error);
          }
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
