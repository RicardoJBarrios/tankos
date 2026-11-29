import { describe, expect, it, vi } from 'vitest';
import { retryableLazy } from './retryable-lazy';

describe('retryableLazy provider contract', () => {
  it('shares concurrent initialization and caches the successful provider', async () => {
    let complete!: (value: object) => void;
    const initialize = vi.fn(() => new Promise<object>((resolve) => { complete = resolve; }));
    const load = retryableLazy(initialize);
    const first = load();
    const second = load();
    expect(first).toBe(second);
    await Promise.resolve();
    expect(initialize).toHaveBeenCalledOnce();
    const provider = {};
    complete(provider);
    await expect(first).resolves.toBe(provider);
    await expect(load()).resolves.toBe(provider);
    expect(initialize).toHaveBeenCalledOnce();
  });

  it.each(['synchronous', 'asynchronous'] as const)(
    'retries after a shared %s failure',
    async (failure) => {
      const error = new Error('initialization failed');
      const initialize = vi.fn()
        .mockImplementationOnce(() => {
          if (failure === 'synchronous') throw error;
          return Promise.reject(error);
        })
        .mockResolvedValue('ready');
      const load = retryableLazy<string>(initialize);
      const first = load();
      expect(load()).toBe(first);
      await expect(first).rejects.toBe(error);
      await expect(load()).resolves.toBe('ready');
      expect(initialize).toHaveBeenCalledTimes(2);
    },
  );

  it('shares a new pending attempt after all callers observe a delayed failure', async () => {
    let rejectFirst!: (error: Error) => void;
    let resolveRetry!: (value: string) => void;
    const initialize = vi.fn()
      .mockImplementationOnce(() => new Promise<string>((_resolve, reject) => { rejectFirst = reject; }))
      .mockImplementationOnce(() => new Promise<string>((resolve) => { resolveRetry = resolve; }));
    const load = retryableLazy<string>(initialize);
    const first = load();
    const second = load();
    const error = new Error('delayed initialization failure');
    const firstResult = expect(first).rejects.toBe(error);
    const secondResult = expect(second).rejects.toBe(error);
    await Promise.resolve();
    rejectFirst(error);
    await Promise.all([firstResult, secondResult]);

    const retry = load();
    const concurrentRetry = load();
    expect(retry).toBe(concurrentRetry);
    await Promise.resolve();
    expect(initialize).toHaveBeenCalledTimes(2);
    resolveRetry('ready');
    await expect(Promise.all([retry, concurrentRetry])).resolves.toEqual(['ready', 'ready']);
    await expect(load()).resolves.toBe('ready');
    expect(initialize).toHaveBeenCalledTimes(2);
  });
});
