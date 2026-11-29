/**
 * Subscribes after an asynchronous provider is ready, preserving cancellation
 * even when registration calls the listener synchronously.
 * @param load Loads a provider capable of observing values.
 * @param listener Receives values while the subscription remains active.
 * @param onLoadError Produces a neutral value if loading or registration fails.
 * @returns An idempotent unsubscribe function.
 */
export function observeLazy<T>(
  load: () => Promise<{ observeSession: (listener: (value: T) => void) => () => void }>,
  listener: (value: T) => void,
  onLoadError: () => T,
): () => void {
  let cancelled = false;
  let registrationFailed = false;
  let unsubscribe: (() => void) | undefined;
  let loading: ReturnType<typeof load>;
  try {
    loading = load();
  } catch (error) {
    loading = Promise.reject(error);
  }
  void loading
    .then((provider) => {
      if (cancelled) return;
      try {
        unsubscribe = provider.observeSession((value) => {
          if (!cancelled && !registrationFailed) listener(value);
        });
      } catch (error) {
        registrationFailed = true;
        throw error;
      }
      if (cancelled) unsubscribe();
    })
    .catch(() => {
      if (!cancelled) listener(onLoadError());
    });
  return () => {
    if (cancelled) return;
    cancelled = true;
    unsubscribe?.();
  };
}
