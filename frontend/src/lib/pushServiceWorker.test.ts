import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SCRIPT = '../../public/push-notifications.js';
const CHROME = 'Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile Safari/604.1';
const MESSAGE = { title: 'Recipe ready', body: 'Omelette', import_id: 'job-1' };

type Handler = (event: unknown) => void;

async function startWorker(userAgent: string, windows: unknown[]) {
  vi.resetModules();
  const handlers: Record<string, Handler> = {};
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('self', {
    navigator: { userAgent },
    registration: { showNotification },
    clients: { matchAll: vi.fn().mockResolvedValue(windows), openWindow },
    addEventListener: (name: string, handler: Handler) => { handlers[name] = handler; },
  });
  await import(SCRIPT);
  const dispatch = async (name: string, event: object) => {
    const waits: Promise<unknown>[] = [];
    handlers[name]({ ...event, waitUntil: (work: Promise<unknown>) => waits.push(work) });
    await Promise.all(waits);
  };
  return { dispatch, showNotification, openWindow };
}

function runningApp() {
  const client = { focus: vi.fn(), postMessage: vi.fn(), navigate: vi.fn().mockResolvedValue(null) };
  client.focus.mockResolvedValue(client);
  return client;
}

const push = { data: { json: () => MESSAGE } };
const close = vi.fn();
const tap = { notification: { close, data: { importId: 'job-1' } } };

beforeEach(() => close.mockClear());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('push service worker', () => {
  it('shows a notification when the app is closed or hidden', async () => {
    for (const windows of [[], [{ visibilityState: 'hidden' }]]) {
      const { dispatch, showNotification } = await startWorker(CHROME, windows);

      await dispatch('push', push);

      expect(showNotification).toHaveBeenCalledWith('Recipe ready',
        expect.objectContaining({ body: 'Omelette', tag: 'job-1', data: { importId: 'job-1' } }));
    }
  });

  it('skips the notification while the app is on screen, except in Safari', async () => {
    const chrome = await startWorker(CHROME, [{ visibilityState: 'visible' }]);
    await chrome.dispatch('push', push);
    expect(chrome.showNotification).not.toHaveBeenCalled();

    const safari = await startWorker(SAFARI, [{ visibilityState: 'visible' }]);
    await safari.dispatch('push', push);
    expect(safari.showNotification).toHaveBeenCalledOnce();
  });

  it('ignores an empty push', async () => {
    const { dispatch, showNotification } = await startWorker(CHROME, []);

    await dispatch('push', { data: null });

    expect(showNotification).not.toHaveBeenCalled();
  });

  it('opens the import in a new window when the app is closed', async () => {
    const { dispatch, openWindow } = await startWorker(CHROME, []);

    await dispatch('notificationclick', tap);

    expect(close).toHaveBeenCalledOnce();
    expect(openWindow).toHaveBeenCalledWith('/recipes?import=job-1');
  });

  it('opens the import in the running app without reloading it', async () => {
    const client = runningApp();
    client.postMessage.mockImplementation((_: unknown, [port]: MessagePort[]) => port.postMessage('opened'));
    const { dispatch, openWindow } = await startWorker(CHROME, [client]);

    await dispatch('notificationclick', tap);

    expect(client.postMessage).toHaveBeenCalledWith({ type: 'open-recipe-import', importId: 'job-1' }, [expect.anything()]);
    expect(client.navigate).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('loads the import link when an older version of the app does not answer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const client = runningApp();
    const { dispatch, openWindow } = await startWorker(CHROME, [client]);

    const tapped = dispatch('notificationclick', tap);
    await vi.advanceTimersByTimeAsync(2000);
    await tapped;

    expect(client.navigate).toHaveBeenCalledWith('/recipes?import=job-1');
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('opens a new window when the older app cannot be moved to the import', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const client = runningApp();
    client.navigate.mockRejectedValue(new TypeError('not controlled'));
    const { dispatch, openWindow } = await startWorker(CHROME, [client]);

    const tapped = dispatch('notificationclick', tap);
    await vi.advanceTimersByTimeAsync(2000);
    await tapped;

    expect(openWindow).toHaveBeenCalledWith('/recipes?import=job-1');
  });

  it('opens a new window when the running app cannot be focused', async () => {
    const { dispatch, openWindow } = await startWorker(CHROME, [{ focus: vi.fn().mockRejectedValue(new Error('gone')) }]);

    await dispatch('notificationclick', tap);

    expect(openWindow).toHaveBeenCalledWith('/recipes?import=job-1');
  });
});
