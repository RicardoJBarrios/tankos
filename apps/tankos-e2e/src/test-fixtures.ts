import { expect, test as base } from '@playwright/test';
import type { BrowserContext } from '@playwright/test';

const emulatorMode = process.env['FIREBASE_EMULATORS'] === 'true';
const localPorts = new Set(['4200', '9099', '8080', '9199']);

function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

/**
 * Checks blocked origins only after the test body completes successfully.
 *
 * @param use Test body callback supplied by Playwright.
 * @param blockedOrigins Origins rejected by the local-network guard.
 * @returns A promise that resolves when the body and isolation assertion pass.
 */
export async function assertNoBlockedOriginsAfterUse(
  use: () => Promise<void>,
  blockedOrigins: Set<string>,
): Promise<void> {
  await use();
  expect(
    [...blockedOrigins],
    'Unexpected external browser requests in Firebase emulator mode',
  ).toEqual([]);
}

/** Allows only the local web server and explicitly configured emulator ports. */
export function isLocalTestRequest(address: string): boolean {
  const url = new URL(address);
  return url.protocol === 'http:' &&
    isLocalHostname(url.hostname) &&
    localPorts.has(url.port);
}

/**
 * Intercepts WebSockets without connecting to their servers.
 * @param context Browser context to guard before pages create sockets.
 * @param blockedOrigins Receives the origins of attempted connections.
 */
export async function blockTestWebSockets(context: BrowserContext, blockedOrigins: Set<string>): Promise<void> {
  await context.routeWebSocket(/.*/, async (socket) => {
    const url = new URL(socket.url());
    if (url.protocol === 'ws:' && isLocalHostname(url.hostname) && url.port === '4200') {
      socket.connectToServer();
      return;
    }
    blockedOrigins.add(url.origin);
    await socket.close();
  });
}

/** Shared browser fixture that prevents emulator tests from reaching remote services. */
export const test = base.extend<{ localNetworkOnly: void }>({
  request: async ({ request }, use) => {
    if (!emulatorMode) {
      await use(request);
      return;
    }
    const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch']);
    const guarded = new Proxy(request, {
      get(target, property) {
        const value = Reflect.get(target, property, target);
        if (typeof property !== 'string' || !methods.has(property) || typeof value !== 'function') {
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return (address: unknown, options: Record<string, unknown> = {}) => {
          if (typeof address !== 'string' || !isLocalTestRequest(address)) {
            throw new Error('Only explicit local HTTP endpoints are allowed in emulator mode');
          }
          return value.call(target, address, { ...options, maxRedirects: 0 });
        };
      },
    });
    await use(guarded);
  },
  localNetworkOnly: [async ({ context }, use) => {
    if (!emulatorMode) {
      await use();
      return;
    }

    const blockedOrigins = new Set<string>();
    await blockTestWebSockets(context, blockedOrigins);
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (isLocalTestRequest(url.href)) {
        await route.continue();
      } else {
        blockedOrigins.add(url.origin);
        await route.abort('blockedbyclient');
      }
    });
    await assertNoBlockedOriginsAfterUse(use, blockedOrigins);
  }, { auto: true }],
});

export { expect };
