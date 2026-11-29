import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthnStore, provideAuthnOperationTimeout, provideAuthnRuntime, type AuthnRuntime, type AuthnSession } from '@tankos/authn';
import { AuthnEmailPasswordUseCases } from '../application/use-cases/authn-email-password.use-cases';
import { retryableLazy } from './retryable-lazy';

describe('provider-neutral runtime timeout contract', () => {
  it('uses the prevalidated compatibility path without reparsing credentials', async () => {
    const signIn = vi.fn(async () => undefined);
    const parse = vi.fn(() => { throw new Error('unexpected second validation'); });
    const cases = new AuthnEmailPasswordUseCases(
      { signIn, requestPasswordReset: vi.fn(async () => undefined) },
      { parse },
      { parse: (input) => input as string },
    );
    const runtime: AuthnRuntime = {
      createUseCases: vi.fn(async () => cases),
      createCredentialChangeUseCases: vi.fn(),
      createAccountDeletionUseCases: vi.fn(),
      createEmailVerificationUseCases: vi.fn(),
      signOut: vi.fn(),
      refreshSession: vi.fn(),
      observeSession: () => () => undefined,
    };
    TestBed.configureTestingModule({ providers: [provideAuthnRuntime(() => runtime)] });
    const store = TestBed.inject(AuthnStore);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    const credentials = { email: 'person@example.com', password: 'secret' };
    await store.signIn(credentials);
    expect(parse).not.toHaveBeenCalled();
    expect(signIn).toHaveBeenCalledExactlyOnceWith(credentials);
  });

  it('rejects invalid input without invoking the optimized neutral runtime', async () => {
    const signInValidated = vi.fn<AuthnRuntime['signInValidated'] & {}>();
    const runtime: AuthnRuntime = {
      createUseCases: vi.fn(),
      signInValidated,
      createCredentialChangeUseCases: vi.fn(),
      createAccountDeletionUseCases: vi.fn(),
      createEmailVerificationUseCases: vi.fn(),
      signOut: vi.fn(),
      refreshSession: vi.fn(),
      observeSession: () => () => undefined,
    };
    TestBed.configureTestingModule({ providers: [provideAuthnRuntime(() => runtime)] });
    const store = TestBed.inject(AuthnStore);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    await expect(store.signIn({ email: 'invalid', password: '' })).rejects.toBeDefined();
    expect(signInValidated).not.toHaveBeenCalled();
    expect(runtime.createUseCases).not.toHaveBeenCalled();
  });

  it.each(
    (['resolve', 'reject'] as const).flatMap((settlement) =>
      [false, true].map((sessionChanges) => ({ settlement, sessionChanges }))),
  )(
    'keeps the optimized sign-in locked until the timed-out provider settles ($settlement, session change: $sessionChanges)',
    async ({ settlement, sessionChanges }) => {
      let complete!: () => void;
      let fail!: (error: Error) => void;
      let notify!: (session: AuthnSession) => void;
      const signInValidated = vi.fn(async (_credentials, guard: () => void) => {
        guard();
        await new Promise<void>((resolve, reject) => { complete = resolve; fail = reject; });
      });
      const runtime: AuthnRuntime = {
        createUseCases: vi.fn(),
        signInValidated,
        createCredentialChangeUseCases: vi.fn(),
        createAccountDeletionUseCases: vi.fn(),
        createEmailVerificationUseCases: vi.fn(),
        signOut: vi.fn(),
        refreshSession: vi.fn(),
        observeSession: (listener) => { notify = listener; return () => undefined; },
      };
      TestBed.configureTestingModule({
        providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(100)],
      });
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      notify({ status: 'anonymous' });
      const credentials = { email: 'person@example.com', password: 'secret' };
      await expect(store.signIn(credentials)).rejects.toMatchObject({ code: 'outcome-unknown' });
      expect(store.signInState()).toMatchObject({ pending: true, error: 'outcome-unknown' });
      await expect(store.signIn(credentials)).rejects.toMatchObject({ code: 'operation-failed' });
      expect(signInValidated).toHaveBeenCalledOnce();
      if (sessionChanges) {
        notify({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
        expect(store.signInState()).toMatchObject({ pending: true, error: null });
      }
      if (settlement === 'resolve') complete();
      else fail(new Error('late provider failure'));
      await vi.waitFor(() => expect(store.signInState().pending).toBe(false));
      expect(store.signInState().error).toBe(sessionChanges ? null : 'outcome-unknown');
      if (sessionChanges) expect(store.identity()?.id).toBe('other');
    },
  );

  it.each(['timeout', 'session change'] as const)(
    'blocks the optimized provider effect after deferred preparation and %s',
    async (interruption) => {
      let notify!: (session: AuthnSession) => void;
      let finishPreparation!: () => void;
      const preparation = new Promise<void>((resolve) => { finishPreparation = resolve; });
      const effect = vi.fn();
      const signInValidated = vi.fn(async (_credentials, guard: () => void) => {
        await preparation;
        guard();
        effect();
      });
      const runtime: AuthnRuntime = {
        createUseCases: vi.fn(),
        signInValidated,
        createCredentialChangeUseCases: vi.fn(),
        createAccountDeletionUseCases: vi.fn(),
        createEmailVerificationUseCases: vi.fn(),
        signOut: vi.fn(),
        refreshSession: vi.fn(),
        observeSession: (listener) => { notify = listener; return () => undefined; },
      };
      TestBed.configureTestingModule({
        providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(100)],
      });
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      notify({ status: 'anonymous' });
      const result = store.signIn({ email: 'person@example.com', password: 'secret' });
      const rejected = expect(result).rejects.toMatchObject({
        code: interruption === 'timeout' ? 'outcome-unknown' : 'operation-failed',
      });
      await vi.waitFor(() => expect(signInValidated).toHaveBeenCalledOnce());
      if (interruption === 'timeout') {
        await rejected;
        expect(store.signInState().pending).toBe(true);
      } else {
        notify({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
      }
      expect(effect).not.toHaveBeenCalled();
      finishPreparation();
      await rejected;
      await vi.waitFor(() => expect(store.signInState().pending).toBe(false));
      expect(effect).not.toHaveBeenCalled();
    },
  );

  it('retries shared preparation after a late rejection without running the expired sign-in', async () => {
    let rejectPreparation!: (error: Error) => void;
    const signIn = vi.fn(async () => undefined);
    const initialize = vi.fn<AuthnRuntime['createUseCases']>()
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectPreparation = reject; }))
      .mockResolvedValue({
        signInValidated: async (_credentials, guard) => { guard(); await signIn(); },
        requestPasswordReset: async () => undefined,
      });
    const createUseCases = retryableLazy(initialize);
    const runtime: AuthnRuntime = {
      createUseCases,
      createCredentialChangeUseCases: vi.fn(),
      createAccountDeletionUseCases: vi.fn(),
      createEmailVerificationUseCases: vi.fn(),
      signOut: vi.fn(),
      refreshSession: vi.fn(),
      observeSession: () => () => undefined,
    };
    TestBed.configureTestingModule({
      providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(100)],
    });
    const store = TestBed.inject(AuthnStore);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    const result = store.signIn({ email: 'person@example.com', password: 'secret' });
    await expect(result).rejects.toMatchObject({ code: 'outcome-unknown' });
    expect(initialize).toHaveBeenCalledOnce();
    expect(store.signInState().pending).toBe(true);
    await expect(store.signIn({ email: 'person@example.com', password: 'secret' }))
      .rejects.toMatchObject({ code: 'operation-failed' });
    expect(initialize).toHaveBeenCalledOnce();
    rejectPreparation(new Error('late initialization failure'));
    await vi.waitFor(() => expect(store.signInState().pending).toBe(false));
    expect(store.signInState().error).toBe('outcome-unknown');
    expect(signIn).not.toHaveBeenCalled();
    await expect(store.signIn({ email: 'person@example.com', password: 'secret' })).resolves.toBeUndefined();
    expect(initialize).toHaveBeenCalledTimes(2);
    expect(signIn).toHaveBeenCalledOnce();
  });

  it('passes validated credentials and a session guard to an optimized neutral runtime', async () => {
    const signInValidated = vi.fn(async (_credentials, guard: () => void) => { guard(); });
    const createUseCases = vi.fn<AuthnRuntime['createUseCases']>();
    const runtime: AuthnRuntime = {
      createUseCases, signInValidated,
      createCredentialChangeUseCases: vi.fn(),
      createAccountDeletionUseCases: vi.fn(),
      createEmailVerificationUseCases: vi.fn(),
      signOut: vi.fn(),
      refreshSession: vi.fn(),
      observeSession: () => () => undefined,
    };
    TestBed.configureTestingModule({ providers: [provideAuthnRuntime(() => runtime)] });
    const store = TestBed.inject(AuthnStore);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    await store.signIn({ email: 'person@example.com', password: 'secret' });
    expect(signInValidated).toHaveBeenCalledOnce();
    expect(signInValidated).toHaveBeenCalledWith(
      { email: 'person@example.com', password: 'secret' }, expect.any(Function),
    );
    expect(createUseCases).not.toHaveBeenCalled();
  });

  it('rejects invalid sign-in input before creating provider operations', async () => {
    const createUseCases = vi.fn<AuthnRuntime['createUseCases']>();
    const runtime: AuthnRuntime = {
      createUseCases,
      createCredentialChangeUseCases: vi.fn(),
      createAccountDeletionUseCases: vi.fn(),
      createEmailVerificationUseCases: vi.fn(),
      signOut: vi.fn(),
      refreshSession: vi.fn(),
      observeSession: () => () => undefined,
    };
    TestBed.configureTestingModule({ providers: [provideAuthnRuntime(() => runtime)] });
    const store = TestBed.inject(AuthnStore);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();

    await expect(store.signIn({ email: 'invalid', password: '' })).rejects.toBeDefined();
    expect(createUseCases).not.toHaveBeenCalled();
  });

  it.each(['timeout', 'session change'] as const)(
    'blocks a legacy provider effect after preparation and %s',
    async (interruption) => {
      let notify!: (session: AuthnSession) => void;
      let finishPreparation!: () => void;
      const preparation = new Promise<void>((resolve) => { finishPreparation = resolve; });
      const signIn = vi.fn(async () => undefined);
      const createUseCases = vi.fn(async () => {
        await preparation;
        return { signInValidated: async (_credentials: unknown, guard: () => void) => { guard(); await signIn(); }, requestPasswordReset: async () => undefined };
      });
      const runtime: AuthnRuntime = {
        createUseCases,
        createCredentialChangeUseCases: vi.fn(),
        createAccountDeletionUseCases: vi.fn(),
        createEmailVerificationUseCases: vi.fn(),
        signOut: vi.fn(),
        refreshSession: vi.fn(),
        observeSession: (listener) => { notify = listener; return () => undefined; },
      };
      TestBed.configureTestingModule({
        providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(100)],
      });
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      notify({ status: 'anonymous' });
      const result = store.signIn({ email: 'person@example.com', password: 'secret' });
      const rejected = expect(result).rejects.toMatchObject({
        code: interruption === 'timeout' ? 'outcome-unknown' : 'operation-failed',
      });
      await vi.waitFor(() => expect(createUseCases).toHaveBeenCalledOnce());
      if (interruption === 'timeout') {
        await rejected;
        expect(store.signInState().pending).toBe(true);
      } else {
        notify({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
      }
      finishPreparation();
      await rejected;
      await vi.waitFor(() => expect(store.signInState().pending).toBe(false));
      expect(signIn).not.toHaveBeenCalled();
    },
  );

  it.each(['timeout', 'session change'] as const)(
    'does not start password recovery after preparation and %s',
    async (interruption) => {
      let notify!: (session: AuthnSession) => void;
      let finishPreparation!: () => void;
      const preparation = new Promise<void>((resolve) => { finishPreparation = resolve; });
      const requestPasswordReset = vi.fn(async () => undefined);
      const createUseCases = vi.fn(async () => {
        await preparation;
        return { signInValidated: async () => undefined, requestPasswordReset };
      });
      const runtime: AuthnRuntime = {
        createUseCases,
        createCredentialChangeUseCases: vi.fn(),
        createAccountDeletionUseCases: vi.fn(),
        createEmailVerificationUseCases: vi.fn(),
        signOut: vi.fn(),
        refreshSession: vi.fn(),
        observeSession: (listener) => { notify = listener; return () => undefined; },
      };
      TestBed.configureTestingModule({
        providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(100)],
      });
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      notify({ status: 'anonymous' });
      const operation = store.requestPasswordReset('person@example.com');
      const rejected = expect(operation).rejects.toMatchObject({
        code: interruption === 'timeout' ? 'outcome-unknown' : 'operation-failed',
      });
      await vi.waitFor(() => expect(createUseCases).toHaveBeenCalledOnce());
      if (interruption === 'timeout') {
        await rejected;
        expect(store.recovery().pending).toBe(true);
        await expect(store.requestPasswordReset('other@example.com'))
          .rejects.toMatchObject({ code: 'operation-failed' });
      } else {
        notify({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
      }
      finishPreparation();
      await rejected;
      await vi.waitFor(() => expect(store.recovery().pending).toBe(false));
      expect(requestPasswordReset).not.toHaveBeenCalled();
    },
  );

  async function setupPendingOperation(kind: 'recovery' | 'account') {
    let notify!: (session: AuthnSession) => void;
    let complete!: () => void;
    let reject!: (reason: Error) => void;
    const pending = vi.fn(() => new Promise<void>((resolve, fail) => {
      complete = resolve;
      reject = fail;
    }));
    const noOp = async () => undefined;
    const runtime: AuthnRuntime = {
      createUseCases: async () => ({ signInValidated: noOp, requestPasswordReset: kind === 'recovery' ? pending : noOp }),
      createCredentialChangeUseCases: async () => ({ changePassword: kind === 'account' ? pending : noOp, changeEmail: noOp }),
      createAccountDeletionUseCases: async () => ({ deleteAccount: noOp }),
      createEmailVerificationUseCases: async () => ({ sendVerificationEmail: noOp }),
      signOut: async (guard) => { guard(); },
      refreshSession: async (_id, guard) => { guard(); },
      observeSession: (listener) => { notify = listener; return () => undefined; },
    };
    TestBed.configureTestingModule({
      providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(100)],
    });
    const store = TestBed.inject(AuthnStore);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    return { store, notify: (session: AuthnSession) => notify(session), pending, complete: () => complete(), reject: (error: Error) => reject(error) };
  }

  it.each(
    (['resolve', 'reject'] as const).flatMap((settlement) =>
      (['none', 'before timeout', 'after timeout'] as const).map((transition) => ({ settlement, transition }))),
  )(
    'keeps recovery locked and scopes its timeout result ($settlement, $transition)',
    async ({ settlement, transition }) => {
      const fixture = await setupPendingOperation('recovery');
      fixture.notify({ status: 'anonymous' });
      const operation = fixture.store.requestPasswordReset('person@example.com');
      if (transition === 'before timeout') {
        await vi.waitFor(() => expect(fixture.pending).toHaveBeenCalledOnce(), { interval: 1 });
        fixture.notify({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
      }
      await expect(operation).rejects.toMatchObject({ code: 'outcome-unknown' });
      if (transition === 'after timeout') {
        fixture.notify({ status: 'authenticated', identity: { id: 'other', displayName: 'Other' } });
      }
      expect(fixture.store.recovery()).toMatchObject({
        pending: true, error: transition === 'none' ? 'outcome-unknown' : null,
      });
      await expect(fixture.store.requestPasswordReset('other@example.com')).rejects.toMatchObject({ code: 'operation-failed' });
      expect(fixture.pending).toHaveBeenCalledOnce();
      if (settlement === 'resolve') fixture.complete();
      else fixture.reject(new Error('late provider failure'));
      await vi.waitFor(() => expect(fixture.store.recovery().pending).toBe(false));
      expect(fixture.store.recovery().error).toBe(transition === 'none' ? 'outcome-unknown' : null);
      if (transition !== 'none') expect(fixture.store.identity()?.id).toBe('other');
    },
  );

  it.each(['resolve', 'reject'] as const)(
    'keeps account mutations locked and hides stale results after an identity change (%s)',
    async (settlement) => {
      const fixture = await setupPendingOperation('account');
      fixture.notify({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
      await expect(fixture.store.changePassword({ currentPassword: 'old', newPassword: 'new' }))
        .rejects.toMatchObject({ code: 'outcome-unknown' });
      fixture.notify({ status: 'authenticated', identity: { id: 'second', displayName: 'Second' } });
      expect(fixture.store.credentialChangeState()).toMatchObject({ pending: true, error: null });
      await expect(fixture.store.signOut()).rejects.toMatchObject({ code: 'operation-failed' });
      expect(fixture.pending).toHaveBeenCalledOnce();
      if (settlement === 'resolve') fixture.complete();
      else fixture.reject(new Error('late provider failure'));
      await vi.waitFor(() => expect(fixture.store.credentialChangeState().pending).toBe(false));
      expect(fixture.store.credentialChangeState().error).toBeNull();
      expect(fixture.store.identity()?.id).toBe('second');
    },
  );

  it.each(
     (['email', 'deletion', 'verification', 'sign-out', 'refresh'] as const)
       .flatMap((kind) => (['resolve', 'reject'] as const)
         .flatMap((settlement) => (['none', 'before timeout', 'after timeout', 'same identity returns'] as const)
           .map((transition) => ({ kind, settlement, transition })))),
   )(
     'retains the account lock after $kind times out until its provider settles ($settlement, transition: $transition)',
     async ({ kind, settlement, transition }) => {
      let notify!: (session: AuthnSession) => void;
      let complete!: () => void;
      let reject!: (error: Error) => void;
      const pending = vi.fn(() => new Promise<void>((resolve, fail) => { complete = resolve; reject = fail; }));
      const noOp = async () => undefined;
      const runtime: AuthnRuntime = {
        createUseCases: async () => ({ signInValidated: noOp, requestPasswordReset: noOp }),
        createCredentialChangeUseCases: async () => ({
          changePassword: noOp, changeEmail: kind === 'email' ? pending : noOp,
        }),
        createAccountDeletionUseCases: async () => ({ deleteAccount: kind === 'deletion' ? pending : noOp }),
        createEmailVerificationUseCases: async () => ({ sendVerificationEmail: kind === 'verification' ? pending : noOp }),
        signOut: kind === 'sign-out' ? pending : noOp,
        refreshSession: kind === 'refresh' ? pending : noOp,
        observeSession: (listener) => { notify = listener; return () => undefined; },
      };
      TestBed.configureTestingModule({
        providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(20)],
      });
      const store = TestBed.inject(AuthnStore);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      notify({ status: 'authenticated', identity: { id: 'first', displayName: 'First' } });
      const actions = {
        email: () => store.changeEmail({ currentPassword: 'old', newEmail: 'new@example.com' }),
        deletion: () => store.deleteAccount({ currentPassword: 'old' }),
        verification: () => store.sendVerificationEmail(),
        'sign-out': () => store.signOut(),
        refresh: () => store.refreshSession(),
      };
      const operation = actions[kind]();
      if (transition === 'before timeout') {
        await vi.waitFor(() => expect(pending).toHaveBeenCalledOnce(), { interval: 1 });
        notify({ status: 'authenticated', identity: { id: 'second', displayName: 'Second' } });
      }
      await expect(operation).rejects.toMatchObject({
        code: kind === 'refresh' ? 'operation-failed' : 'outcome-unknown',
      });
      const states = {
        email: () => store.credentialChangeState(),
        deletion: () => store.accountDeletionState(),
        verification: () => store.verification(),
        'sign-out': () => store.signOutAction(),
        refresh: () => store.sessionRefresh(),
      };
      if (transition === 'after timeout') {
        notify({ status: 'authenticated', identity: { id: 'second', displayName: 'Second' } });
      }
      if (transition === 'same identity returns') {
        notify({ status: 'anonymous' });
        notify({ status: 'authenticated', identity: { id: 'first', displayName: 'First again' } });
      }
      const expectedError = transition === 'none'
        ? kind === 'refresh' ? 'operation-failed' : 'outcome-unknown'
        : null;
      expect(states[kind]()).toMatchObject({ pending: true, error: expectedError });
      await expect(store.changePassword({ currentPassword: 'old', newPassword: 'new' }))
        .rejects.toMatchObject({ code: 'operation-failed' });
      expect(pending).toHaveBeenCalledOnce();
      if (settlement === 'resolve') complete();
      else reject(new Error('late provider failure'));
      await vi.waitFor(() => expect(states[kind]()).toEqual({ pending: false, error: expectedError }));
      await vi.waitFor(async () => {
        await expect(store.changePassword({ currentPassword: 'old', newPassword: 'new' })).resolves.toBeUndefined();
      });
      if (transition !== 'none') {
        expect(store.identity()?.id).toBe(transition === 'same identity returns' ? 'first' : 'second');
      }
    },
  );

  it('keeps the sign-in lock until a timed-out provider settles and accepts its observed session', async () => {
    let notify!: (session: AuthnSession) => void;
    let complete!: () => void;
    const signIn = vi.fn(() => new Promise<void>((resolve) => { complete = resolve; }));
    const noOp = async () => undefined;
    const runtime: AuthnRuntime = {
      createUseCases: async () => ({ signInValidated: async (_credentials, guard) => { guard(); await signIn(); }, requestPasswordReset: noOp }),
      createCredentialChangeUseCases: async () => ({ changePassword: noOp, changeEmail: noOp }),
      createAccountDeletionUseCases: async () => ({ deleteAccount: noOp }),
      createEmailVerificationUseCases: async () => ({ sendVerificationEmail: noOp }),
      signOut: async (guard) => { guard(); },
      refreshSession: async (_id, guard) => { guard(); },
      observeSession: (listener) => { notify = listener; return () => undefined; },
    };
    TestBed.configureTestingModule({
      providers: [provideAuthnRuntime(() => runtime), provideAuthnOperationTimeout(20)],
    });
    const store = TestBed.inject(AuthnStore);
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
    notify({ status: 'anonymous' });
    const credentials = { email: 'person@example.com', password: 'secret' };
    await expect(store.signIn(credentials)).rejects.toMatchObject({ code: 'outcome-unknown' });
    expect(store.signInState().pending).toBe(true);
    await expect(store.signIn(credentials)).rejects.toMatchObject({ code: 'operation-failed' });
    expect(signIn).toHaveBeenCalledOnce();
    notify({ status: 'authenticated', identity: { id: 'user', displayName: 'Person' } });
    complete();
    await vi.waitFor(() => expect(store.signInState().pending).toBe(false));
    expect(store.session().status).toBe('authenticated');
  });
});
