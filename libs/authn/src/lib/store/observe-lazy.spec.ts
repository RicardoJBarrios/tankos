import { describe, expect, it, vi } from 'vitest';
import { observeLazy } from './observe-lazy';

describe('observeLazy provider contract', () => {
  it('suppresses registration and failure after cancellation during loading', async () => {
    let reject!: (reason: Error) => void;
    const load = () => new Promise<{ observeSession: (listener: (value: string) => void) => () => void }>(
      (_resolve, fail) => { reject = fail; },
    );
    const listener = vi.fn();
    const stop = observeLazy(load, listener, () => 'error');
    stop();
    reject(new Error('late'));
    await Promise.resolve();
    await Promise.resolve();
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not register a cancelled observer when a shared load succeeds', async () => {
    let resolve!: (provider: { observeSession: (listener: (value: string) => void) => () => void }) => void;
    const pending = new Promise<{ observeSession: (listener: (value: string) => void) => () => void }>(
      (complete) => { resolve = complete; },
    );
    const cancelledListener = vi.fn();
    const activeListener = vi.fn();
    const unsubscribe = vi.fn();
    const observeSession = vi.fn((listener: (value: string) => void) => {
      listener('ready');
      return unsubscribe;
    });
    const stopCancelled = observeLazy(() => pending, cancelledListener, () => 'error');
    const stopActive = observeLazy(() => pending, activeListener, () => 'error');
    stopCancelled();
    resolve({ observeSession });

    await vi.waitFor(() => expect(activeListener).toHaveBeenCalledExactlyOnceWith('ready'));
    expect(cancelledListener).not.toHaveBeenCalled();
    expect(observeSession).toHaveBeenCalledOnce();
    expect(unsubscribe).not.toHaveBeenCalled();
    stopActive();
    stopCancelled();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('unsubscribes exactly once when cancelled synchronously during registration', async () => {
    const unsubscribe = vi.fn();
    let emit!: (value: string) => void;
    const listener = vi.fn(() => stop());
    const stop = observeLazy(async () => ({
      observeSession: (next: (value: string) => void) => {
        emit = next;
        next('initial');
        return unsubscribe;
      },
    }), listener, () => 'error');
    await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
    emit('late');
    stop();
    expect(listener).toHaveBeenCalledExactlyOnceWith('initial');
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('reports provider loading errors without exposing the original error', async () => {
    const listener = vi.fn();
    observeLazy<string>(async () => { throw new Error('private'); }, listener, () => 'error');
    await vi.waitFor(() => expect(listener).toHaveBeenCalledExactlyOnceWith('error'));
  });

  it('ignores late emissions from a registration that threw', async () => {
    let emit!: (value: string) => void;
    const listener = vi.fn();
    const stop = observeLazy<string>(async () => ({
      observeSession: (next) => {
        emit = next;
        throw new Error('private registration failure');
      },
    }), listener, () => 'error');

    await vi.waitFor(() => expect(listener).toHaveBeenCalledExactlyOnceWith('error'));
    emit('stale session');
    expect(listener).toHaveBeenCalledExactlyOnceWith('error');
    stop();
  });

  it('normalizes a synchronous loading failure and allows immediate cancellation', async () => {
    const load = (): Promise<{ observeSession: (listener: (value: string) => void) => () => void }> => {
      throw new Error('private');
    };
    const active = vi.fn();
    const cancelled = vi.fn();
    expect(() => observeLazy(load, active, () => 'error')).not.toThrow();
    const stop = observeLazy(load, cancelled, () => 'error');
    stop();
    await vi.waitFor(() => expect(active).toHaveBeenCalledExactlyOnceWith('error'));
    expect(cancelled).not.toHaveBeenCalled();
  });
});
