import { TestBed } from '@angular/core/testing';
import { ApplicationRef } from '@angular/core';
import type { Auth } from 'firebase/auth';
import { describe, expect, it, vi } from 'vitest';
import { AuthnSignInRuntime, provideFirebaseAuthn } from './firebase-authn-sign-in-runtime'
import { provideAuthnOperationTimeout } from '../../store/authn-runtime';
import { AuthnStore } from '../../store/authn.store';

describe('AuthnSignInRuntime', () => {
  it('checks the operation guard after the lazy provider resolves', async () => {
    let resolve!: (auth: Auth) => void;
    const load = vi.fn(() => new Promise<Auth>((finish) => { resolve = finish; }));
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const failure = new Error('session changed');
    const guard = vi.fn(() => { throw failure; });
    const result = runtime.signInValidated({ email: 'person@example.com', password: 'secret' }, guard);
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    expect(guard).not.toHaveBeenCalled();
    resolve({} as Auth);
    await expect(result).rejects.toBe(failure);
    expect(guard).toHaveBeenCalledOnce();
  });

  it('checks the migrated use-case guard after deferred Firebase initialization', async () => {
    let resolve!: (auth: Auth) => void;
    const load = vi.fn(() => new Promise<Auth>((finish) => { resolve = finish; }));
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const preparation = runtime.createUseCases();
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    resolve({} as Auth);
    const cases = await preparation;
    const failure = new Error('session changed');
    const guard = vi.fn(() => { throw failure; });
    expect(() => cases.signInValidated({ email: 'person@example.com', password: 'secret' }, guard))
      .toThrow(failure);
    expect(guard).toHaveBeenCalledOnce();
  });

  it('shares one Firebase initialization across concurrent use-case requests', async () => {
    let complete!: (auth: Auth) => void;
    const load = vi.fn(() => new Promise<Auth>((resolve) => { complete = resolve; }));
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const first = runtime.createUseCases();
    const second = runtime.createUseCases();
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    complete({} as Auth);
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    await runtime.createUseCases();
    expect(load).toHaveBeenCalledOnce();
  });

  it('recovers observation after repeated asynchronous loader failures', async () => {
    const stop = vi.fn();
    const observe = vi.fn((listener) => {
      listener(null);
      return stop;
    });
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('still offline'))
      .mockResolvedValue({ onAuthStateChanged: observe } as unknown as Auth);
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);

    for (let attempt = 0; attempt < 2; attempt++) {
      const listener = vi.fn();
      const unsubscribe = runtime.observeSession(listener);
      await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce());
      expect(listener).toHaveBeenCalledWith(expect.objectContaining({
        status: 'error', error: expect.objectContaining({ code: 'operation-failed' }),
      }));
      unsubscribe();
    }

    const listener = vi.fn();
    const unsubscribe = runtime.observeSession(listener);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith({ status: 'anonymous' }));
    expect(load).toHaveBeenCalledTimes(3);
    expect(observe).toHaveBeenCalledOnce();
    unsubscribe();
    unsubscribe();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('does not register a cancelled observer while a replacement shares the pending load', async () => {
    let resolve!: (auth: Auth) => void;
    const load = vi.fn(() => new Promise<Auth>((finish) => { resolve = finish; }));
    const stop = vi.fn();
    const observe = vi.fn((listener) => {
      listener(null);
      return stop;
    });
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const cancelled = vi.fn();
    const unsubscribe = runtime.observeSession(cancelled);
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    unsubscribe();
    const active = vi.fn();
    const stopActive = runtime.observeSession(active);
    resolve({ onAuthStateChanged: observe } as unknown as Auth);
    await vi.waitFor(() => expect(active).toHaveBeenCalledWith({ status: 'anonymous' }));
    expect(cancelled).not.toHaveBeenCalled();
    expect(observe).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledOnce();
    stopActive();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('reports a shared load failure only to the replacement and permits a later retry', async () => {
    let reject!: (error: Error) => void;
    const pending = new Promise<Auth>((_resolve, fail) => { reject = fail; });
    const stop = vi.fn();
    const observe = vi.fn((listener) => {
      listener(null);
      return stop;
    });
    const load = vi.fn()
      .mockReturnValueOnce(pending)
      .mockResolvedValue({ onAuthStateChanged: observe } as unknown as Auth);
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const cancelled = vi.fn();
    const unsubscribe = runtime.observeSession(cancelled);
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    unsubscribe();
    const replacement = vi.fn();
    const stopReplacement = runtime.observeSession(replacement);
    reject(new Error('private load failure'));
    await vi.waitFor(() => expect(replacement).toHaveBeenCalledOnce());
    expect(replacement).toHaveBeenCalledWith(expect.objectContaining({
      status: 'error', error: expect.objectContaining({ code: 'operation-failed' }),
    }));
    expect(cancelled).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledOnce();
    expect(observe).not.toHaveBeenCalled();
    stopReplacement();

    const retried = vi.fn();
    const stopRetried = runtime.observeSession(retried);
    await vi.waitFor(() => expect(retried).toHaveBeenCalledWith({ status: 'anonymous' }));
    expect(load).toHaveBeenCalledTimes(2);
    expect(observe).toHaveBeenCalledOnce();
    stopRetried();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('cleans up when the listener cancels during synchronous observer registration', async () => {
    const stop = vi.fn();
    let notify!: (user: null) => void;
    const observe = vi.fn((listener: (user: null) => void) => {
      notify = listener;
      return stop;
    });
    TestBed.configureTestingModule({
      providers: [provideFirebaseAuthn(() => async () => ({ onAuthStateChanged: observe } as unknown as Auth))],
    });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const listener = vi.fn(() => unsubscribe());
    const unsubscribe = runtime.observeSession(listener);

    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
    expect(listener).toHaveBeenCalledExactlyOnceWith({ status: 'initializing' });
    expect(observe).toHaveBeenCalledOnce();
    notify(null);
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('reports synchronous loader errors and permits a retry', async () => {
    const load = vi.fn()
      .mockImplementationOnce(() => { throw new Error('private failure'); })
      .mockResolvedValue({} as Auth);
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const listener = vi.fn();
    const unsubscribe = runtime.observeSession(listener);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce());
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({
      status: 'error', error: expect.objectContaining({ code: 'operation-failed' }),
    }));
    unsubscribe();
    await expect(runtime.createUseCases()).resolves.toBeDefined();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('suppresses a pending load failure after cancellation and permits a later observer', async () => {
    let reject!: (reason: Error) => void;
    const pendingLoad = new Promise<Auth>((_, fail) => { reject = fail; });
    const stop = vi.fn();
    const observe = vi.fn((listener) => {
      listener(null);
      return stop;
    });
    const load = vi.fn()
      .mockReturnValueOnce(pendingLoad)
      .mockResolvedValue({ onAuthStateChanged: observe } as unknown as Auth);
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const cancelled = vi.fn();
    const unsubscribe = runtime.observeSession(cancelled);
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    unsubscribe();
    reject(new Error('offline'));
    await expect(pendingLoad).rejects.toThrow('offline');
    const active = vi.fn();
    const stopActive = runtime.observeSession(active);
    await vi.waitFor(() => expect(active).toHaveBeenCalledWith({ status: 'anonymous' }));
    stopActive();
    expect(cancelled).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(2);
    expect(observe).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('retries adapter construction after a transient loader failure', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({} as Auth);
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => load)] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    await expect(runtime.createUseCases()).rejects.toThrow('offline');
    await expect(runtime.createUseCases()).resolves.toBeDefined();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('reports synchronous observer registration failure without exposing details', async () => {
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => async () => ({} as Auth))] });
    const listener = vi.fn();
    const unsubscribe = TestBed.inject(AuthnSignInRuntime).observeSession(listener);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(2));
    expect(listener.mock.calls[0][0]).toEqual({ status: 'initializing' });
    expect(listener.mock.calls[1][0]).toMatchObject({ status: 'error', error: { code: 'operation-failed' } });
    unsubscribe();
  });

  it('reloads the current user and forces a token refresh', async () => {
    const user = { uid: 'first', email: null, displayName: null, reload: vi.fn().mockResolvedValue(undefined), getIdToken: vi.fn().mockResolvedValue('private-token') };
    const auth = { currentUser: user, onAuthStateChanged: (listener: (value: typeof user) => void) => { listener(user); return () => undefined; } };
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => async () => (auth as unknown as Auth))] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const listener = vi.fn();
    const stop = runtime.observeSession(listener);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 'authenticated' })));
    const result = await runtime.refreshSession('first', () => undefined);
    expect(result).toBeUndefined();
    expect(user.reload).toHaveBeenCalledOnce();
    expect(user.getIdToken).toHaveBeenCalledWith(true);
    stop();
  });

  it('does not refresh the old user token if the current user changes during reload', async () => {
    let finish!: () => void;
    const user = { uid: 'first', email: null, displayName: null, reload: vi.fn(() => new Promise<void>((resolve) => { finish = resolve; })), getIdToken: vi.fn() };
    const auth = { currentUser: user as typeof user | null, onAuthStateChanged: (listener: (value: typeof user) => void) => { listener(user); return () => undefined; } };
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => async () => (auth as unknown as Auth))] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const listener = vi.fn();
    const stop = runtime.observeSession(listener);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 'authenticated' })));
    const result = runtime.refreshSession('first', () => undefined);
    await vi.waitFor(() => expect(user.reload).toHaveBeenCalledOnce());
    auth.currentUser = null;
    finish();
    await expect(result).rejects.toMatchObject({ code: 'operation-failed' });
    expect(user.getIdToken).not.toHaveBeenCalled();
    stop();
  });

  it.each(
    (['resolve', 'reject'] as const).flatMap((settlement) =>
      [false, true].map((changeSession) => ({ settlement, changeSession }))),
  )(
    'keeps the refresh lock and prevents a token refresh after timeout ($settlement, identity change: $changeSession)',
    async ({ settlement, changeSession }) => {
      let complete!: () => void;
      let fail!: (error: Error) => void;
      const first = {
        uid: 'first', email: null, displayName: 'First',
        reload: vi.fn(() => new Promise<void>((resolve, reject) => { complete = resolve; fail = reject; })),
        getIdToken: vi.fn(),
      };
      const second = { uid: 'second', email: null, displayName: 'Second', reload: vi.fn(), getIdToken: vi.fn() };
      let notify!: (user: typeof first) => void;
      const auth = {
        currentUser: first,
        onAuthStateChanged: (listener: (user: typeof first) => void) => {
          notify = listener;
          listener(first);
          return () => undefined;
        },
      };
      TestBed.configureTestingModule({
        providers: [provideFirebaseAuthn(() => async () => (auth as unknown as Auth)), provideAuthnOperationTimeout(20)],
      });
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      await vi.waitFor(() => expect(store.identity()?.id).toBe('first'));
      await expect(store.refreshSession()).rejects.toMatchObject({ code: 'operation-failed' });
      expect(first.reload).toHaveBeenCalledOnce();
      if (changeSession) {
        auth.currentUser = second;
        notify(second);
      }
      const expectedError = changeSession ? null : 'operation-failed';
      expect(store.sessionRefresh()).toMatchObject({ pending: true, error: expectedError });
      await expect(store.refreshSession()).rejects.toMatchObject({ code: 'operation-failed' });
      if (settlement === 'resolve') complete();
      else fail(new Error('late reload failure'));
      await vi.waitFor(() => expect(store.sessionRefresh()).toEqual({ pending: false, error: expectedError }));
      expect(first.getIdToken).not.toHaveBeenCalled();
      expect(store.identity()?.id).toBe(changeSession ? 'second' : 'first');
    },
  );

  it('rejects a provider user that differs from the observed identity', async () => {
    const user = { uid: 'other', email: null, displayName: null, reload: vi.fn(), getIdToken: vi.fn() };
    const auth = { currentUser: user, onAuthStateChanged: (listener: (value: typeof user) => void) => { listener(user); return () => undefined; } };
    TestBed.configureTestingModule({ providers: [provideFirebaseAuthn(() => async () => (auth as unknown as Auth))] });
    const runtime = TestBed.inject(AuthnSignInRuntime);
    const listener = vi.fn();
    const stop = runtime.observeSession(listener);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 'authenticated' })));
    await expect(runtime.refreshSession('first', () => undefined))
      .rejects.toMatchObject({ code: 'operation-failed' });
    expect(user.reload).not.toHaveBeenCalled();
    stop();
  });
});
