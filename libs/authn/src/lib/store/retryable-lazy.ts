/**
 * Shares an asynchronous initialization and retries after a failed attempt.
 * A successful result remains cached; synchronous failures become rejections.
 * @param initialize Creates the value on demand.
 * @returns A function that retrieves the shared initialization promise.
 */
export function retryableLazy<T>(initialize: () => Promise<T>): () => Promise<T> {
  let current: Promise<T> | undefined;
  return () => {
    if (current) return current;
    const pending = Promise.resolve().then(initialize);
    current = pending;
    void pending.catch(() => {
      if (current === pending) current = undefined;
    });
    return pending;
  };
}
