import {
  assertNoBlockedOriginsAfterUse,
  blockTestWebSockets,
  expect,
  isLocalTestRequest,
  test,
} from './test-fixtures';

test('allows only the local application and emulator HTTP endpoints', () => {
  for (const port of [4200, 9099, 8080, 9199]) {
    expect(isLocalTestRequest(`http://127.0.0.1:${port}/`)).toBe(true);
    expect(isLocalTestRequest(`http://localhost:${port}/`)).toBe(true);
  }
  expect(isLocalTestRequest('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword')).toBe(false);
  expect(isLocalTestRequest('http://localhost:9999/')).toBe(false);
  expect(isLocalTestRequest('http://localhost.example.com:9099/')).toBe(false);
  expect(isLocalTestRequest('https://localhost:9099/')).toBe(false);
});

test('blocks remote Node API requests in emulator mode', async ({ request }) => {
  test.skip(process.env['FIREBASE_EMULATORS'] !== 'true', 'Requires emulator isolation');
  expect(() => request.get('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword'))
    .toThrow('Only explicit local HTTP endpoints are allowed');
  expect(() => request.post('http://localhost:9999/'))
    .toThrow('Only explicit local HTTP endpoints are allowed');
});

test('preserves a test-body failure when blocked origins were recorded', async () => {
  const primaryError = new Error('test body failed');
  const blockedOrigins = new Set(['https://example.com']);

  await expect(
    assertNoBlockedOriginsAfterUse(async () => {
      throw primaryError;
    }, blockedOrigins),
  ).rejects.toBe(primaryError);
});

test('asserts blocked origins after a successful test body', async () => {
  const blockedOrigins = new Set(['https://example.com']);

  await expect(
    assertNoBlockedOriginsAfterUse(async () => {}, blockedOrigins),
  ).rejects.toThrow('Unexpected external browser requests in Firebase emulator mode');
});

test('intercepts browser WebSockets without connecting to the server', async ({ browser }) => {
  const context = await browser.newContext();
  const blocked = new Set<string>();
  try {
    await blockTestWebSockets(context, blocked);
    const page = await context.newPage();
    await page.goto('http://localhost:4200/');
    await page.evaluate(() => new Promise<void>((resolve) => {
      const socket = new WebSocket('ws://localhost:9099/isolation-test');
      socket.addEventListener('close', () => resolve());
    }));
    expect([...blocked]).toEqual(['ws://localhost:9099']);
  } finally {
    await context.close();
  }
});
