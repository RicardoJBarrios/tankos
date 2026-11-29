import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { randomUUID } from 'node:crypto';
import { expect, test } from './test-fixtures';
import { cleanupRulesFixture } from './rules-fixture-cleanup';

test('Storage rules fixture cleanup preserves both failures', async () => {
  const removalError = new Error('Storage removal failed');
  const cleanupError = new Error('Storage environment cleanup failed');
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

test.describe('Storage deny-by-default rules', () => {
  test.skip(process.env['FIREBASE_EMULATORS'] !== 'true', 'Requires local Firebase emulators');

  let environment: RulesTestEnvironment;
  const directory = `rules-test-${randomUUID()}`;
  test.beforeAll(async () => {
    environment = await initializeTestEnvironment({
      projectId: 'demo-tankos',
      storage: { host: '127.0.0.1', port: 9199 },
    });
    await environment.withSecurityRulesDisabled(async (context) => {
      await assertSucceeds(Promise.resolve(context.storage().ref(`${directory}/existing`).putString('fixture')));
    });
  });

  test.afterAll(async () => {
    if (!environment) return;
    await cleanupRulesFixture(
      async () => {
        await environment.withSecurityRulesDisabled(async (context) => {
          const fixture = context.storage().ref(`${directory}/existing`);
          await assertSucceeds(fixture.delete());
          await expect(fixture.getMetadata()).rejects.toMatchObject({
            code: 'storage/object-not-found',
          });
        });
      },
      () => environment.cleanup(),
    );
  });

  for (const identity of ['anonymous', 'authenticated'] as const) {
    test(`denies object reads and writes to ${identity} clients`, async () => {
      const context = identity === 'anonymous'
        ? environment.unauthenticatedContext()
        : environment.authenticatedContext('user-a');
      const storage = context.storage();
      await assertFails(storage.ref(`${directory}/existing`).getDownloadURL());
      await assertFails(storage.ref(directory).listAll());
      await assertFails(Promise.resolve(storage.ref(`${directory}/new`).putString('test')));
      await assertFails(Promise.resolve(storage.ref(`${directory}/existing`).putString('replacement')));
      await assertFails(storage.ref(`${directory}/existing`).delete());
    });
  }
});
