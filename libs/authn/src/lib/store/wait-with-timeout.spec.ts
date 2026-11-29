import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitWithTimeout } from './wait-with-timeout';

describe('waitWithTimeout', () => {
  afterEach(() => vi.useRealTimers());

  it('returns the value and clears the timer when the operation finishes', async () => {
    vi.useFakeTimers();
    await expect(waitWithTimeout(Promise.resolve(42), 100)).resolves.toEqual({
      status: 'completed', value: 42,
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('propagates the original error and clears the timer', async () => {
    vi.useFakeTimers();
    const error = new Error('failure');
    await expect(waitWithTimeout(Promise.reject(error), 100)).rejects.toBe(error);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['resolve', 'reject'] as const)(
    'does not invoke the timeout callback when the operation settles just before the deadline (%s)',
    async (settlement) => {
      vi.useFakeTimers();
      let finish!: (value: string) => void;
      let fail!: (error: Error) => void;
      const operation = new Promise<string>((resolve, reject) => { finish = resolve; fail = reject; });
      const onTimeout = vi.fn();
      const waiting = waitWithTimeout(operation, 100, onTimeout);
      const error = new Error('provider failure');
      const assertion = settlement === 'resolve'
        ? expect(waiting).resolves.toEqual({ status: 'completed', value: 'ready' })
        : expect(waiting).rejects.toBe(error);
      await vi.advanceTimersByTimeAsync(99);
      if (settlement === 'resolve') finish('ready');
      else fail(error);
      await assertion;
      await vi.advanceTimersByTimeAsync(100);
      expect(onTimeout).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('times out without cancelling the underlying operation', async () => {
    vi.useFakeTimers();
    let finish!: (value: string) => void;
    const operation = new Promise<string>((resolve) => { finish = resolve; });
    const waiting = waitWithTimeout(operation, 100);
    await vi.advanceTimersByTimeAsync(100);
    await expect(waiting).resolves.toEqual({ status: 'timed-out' });
    finish('eventual result');
    await expect(operation).resolves.toBe('eventual result');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('handles a late rejection after timeout', async () => {
    vi.useFakeTimers();
    let reject!: (error: Error) => void;
    const operation = new Promise<void>((_resolve, fail) => { reject = fail; });
    const waiting = waitWithTimeout(operation, 100);
    await vi.advanceTimersByTimeAsync(100);
    await expect(waiting).resolves.toEqual({ status: 'timed-out' });
    const error = new Error('late failure');
    reject(error);
    await expect(operation).rejects.toBe(error);
  });

  it('rejects if the timeout callback throws and still observes a late operation rejection', async () => {
    vi.useFakeTimers();
    let reject!: (error: Error) => void;
    const operation = new Promise<void>((_resolve, fail) => { reject = fail; });
    const callbackError = new Error('callback failure');
    const onTimeout = vi.fn(() => { throw callbackError; });
    const waiting = waitWithTimeout(operation, 100, onTimeout);
    const assertion = expect(waiting).rejects.toBe(callbackError);
    await vi.advanceTimersByTimeAsync(100);
    await assertion;
    expect(onTimeout).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    const lateError = new Error('late failure');
    reject(lateError);
    await expect(operation).rejects.toBe(lateError);
  });

  it.each([0, -1, 1.5, Infinity, NaN, 2_147_483_648])(
    'rejects an invalid timeout: %s',
    async (timeoutMs) => {
      await expect(waitWithTimeout(Promise.resolve(), timeoutMs)).rejects.toThrow(RangeError);
    },
  );

  it('observes a later operation rejection even when the timeout is invalid', async () => {
    let reject!: (error: Error) => void;
    const operation = new Promise<void>((_resolve, fail) => { reject = fail; });
    const observeRejection = vi.spyOn(operation, 'catch');
    await expect(waitWithTimeout(operation, 0)).rejects.toThrow(RangeError);
    expect(observeRejection).toHaveBeenCalledOnce();
    reject(new Error('late failure'));
    await Promise.resolve();
  });
});
