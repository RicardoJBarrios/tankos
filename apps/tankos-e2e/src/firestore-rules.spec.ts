import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { randomUUID } from 'node:crypto';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { expect, test } from './test-fixtures';
import { cleanupRulesFixture } from './rules-fixture-cleanup';

test('Firestore rules fixture cleanup preserves both failures', async () => {
  const removalError = new Error('Firestore removal failed');
  const cleanupError = new Error('Firestore environment cleanup failed');
  const calls: string[] = [];
  await expect(cleanupRulesFixture(
    async () => { calls.push('remove'); throw removalError; },
    async () => { calls.push('cleanup'); throw cleanupError; },
  )).rejects.toMatchObject({
    message: 'Fixture removal and environment cleanup both failed',
    errors: [removalError, cleanupError],
  });
  expect(calls).toEqual(['remove', 'cleanup']);
});

test('rules fixture cleanup preserves single failures and completes on success', async () => {
  for (const failing of ['remove', 'cleanup', 'neither'] as const) {
    const error = new Error(failing);
    const calls: string[] = [];
    const result = cleanupRulesFixture(
      async () => {
        calls.push('remove');
        if (failing === 'remove') throw error;
      },
      async () => {
        calls.push('cleanup');
        if (failing === 'cleanup') throw error;
      },
    );
    if (failing === 'neither') {
      await expect(result).resolves.toBeUndefined();
    } else {
      await expect(result).rejects.toBe(error);
    }
    expect(calls).toEqual(['remove', 'cleanup']);
  }
});

test.describe('Firestore deny-by-default rules', () => {
  test.skip(process.env['FIREBASE_EMULATORS'] !== 'true', 'Requires local Firebase emulators');

  let environment: RulesTestEnvironment;
  const collectionPath = `rules-test-${randomUUID()}`;
  test.beforeAll(async () => {
    environment = await initializeTestEnvironment({
      projectId: 'demo-tankos',
      firestore: { host: '127.0.0.1', port: 8080 },
    });
    await environment.withSecurityRulesDisabled(async (context) => {
      await assertSucceeds(setDoc(doc(context.firestore(), collectionPath, 'existing'), { owner: 'user-a' }));
    });
  });

  test.afterAll(async () => {
    if (!environment) return;
    await cleanupRulesFixture(
      async () => {
        await environment.withSecurityRulesDisabled(async (context) => {
          const fixture = doc(context.firestore(), collectionPath, 'existing');
          await assertSucceeds(deleteDoc(fixture));
          expect((await getDoc(fixture)).exists()).toBe(false);
        });
      },
      () => environment.cleanup(),
    );
  });

  for (const identity of ['anonymous', 'authenticated'] as const) {
    test(`denies document and collection access to ${identity} clients`, async () => {
      const context = identity === 'anonymous'
        ? environment.unauthenticatedContext()
        : environment.authenticatedContext('user-a');
      const db = context.firestore();
      const existing = doc(db, collectionPath, 'existing');
      await assertFails(getDoc(existing));
      await assertFails(getDocs(collection(db, collectionPath)));
      await assertFails(setDoc(doc(db, collectionPath, 'new'), { owner: 'user-a' }));
      await assertFails(updateDoc(existing, { owner: 'user-b' }));
      await assertFails(deleteDoc(existing));
    });
  }
});
