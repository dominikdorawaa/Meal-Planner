import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  forgetSubscription,
  loadNotificationKey,
  notificationPermission,
  notificationsTurnedOff,
  saveSubscription,
  storeNotificationsTurnedOff,
} from './pushNotifications';
import { clearPushStubs, stubPush } from './pushFixtures';

const fetchMock = vi.fn();

function respondWith(body: unknown) {
  vi.stubGlobal('fetch', fetchMock.mockImplementation(async () => new Response(JSON.stringify(body))));
}

afterEach(() => {
  clearPushStubs();
  fetchMock.mockReset();
});

describe('pushNotifications', () => {
  it('stays quiet in browsers without push', async () => {
    expect(notificationPermission()).toBe('unsupported');
    expect(await loadNotificationKey()).toBeNull();
    await expect(forgetSubscription()).resolves.toBeUndefined();
  });

  it('loads the key only when notifications can work', async () => {
    const { getRegistration, notification } = stubPush('default');
    respondWith({ public_key: 'server-key' });

    expect(notificationPermission()).toBe('default');
    expect(await loadNotificationKey()).toBe('server-key');

    respondWith({});
    expect(await loadNotificationKey()).toBeNull();

    fetchMock.mockClear();
    getRegistration.mockResolvedValue(undefined);
    expect(await loadNotificationKey()).toBeNull();
    notification.permission = 'denied';
    expect(await loadNotificationKey()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the subscription to the backend', async () => {
    const { pushManager } = stubPush('granted');
    respondWith(undefined);

    await saveSubscription('server-key');

    expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: 'server-key' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain('/api/push/subscription');
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body)).toEqual({ endpoint: 'https://push.example.com/1', keys: { p256dh: 'key', auth: 'auth' } });
  });

  it('replaces a subscription made with an older server key', async () => {
    const { pushManager, subscription } = stubPush('granted');
    respondWith(undefined);
    pushManager.subscribe.mockRejectedValueOnce(new Error('different key'));

    await saveSubscription('new-key');

    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(pushManager.subscribe).toHaveBeenCalledTimes(2);
  });

  it('drops a new subscription the backend did not save but keeps a known one', async () => {
    const { pushManager, subscription } = stubPush('granted');
    vi.stubGlobal('fetch', fetchMock.mockRejectedValue(new Error('offline')));

    await expect(saveSubscription('server-key')).rejects.toThrow();
    expect(subscription.unsubscribe).not.toHaveBeenCalled();

    pushManager.getSubscription.mockResolvedValue(null);
    await expect(saveSubscription('server-key')).rejects.toThrow();
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
  });

  it('reports when the browser refuses to subscribe', async () => {
    const { pushManager } = stubPush('granted');
    pushManager.subscribe.mockRejectedValue(new Error('refused'));
    pushManager.getSubscription.mockResolvedValue(null);

    await expect(saveSubscription('server-key')).rejects.toThrow('refused');
  });

  it('remembers that notifications were turned off', () => {
    expect(notificationsTurnedOff()).toBe(false);
    storeNotificationsTurnedOff(true);
    expect(notificationsTurnedOff()).toBe(true);
    storeNotificationsTurnedOff(false);
    expect(notificationsTurnedOff()).toBe(false);
  });

  it('works without access to storage', () => {
    vi.stubGlobal('localStorage', undefined);

    expect(() => storeNotificationsTurnedOff(true)).not.toThrow();
    expect(notificationsTurnedOff()).toBe(false);
  });

  it('forgets the subscription of this device', async () => {
    const { subscription } = stubPush('granted');

    await forgetSubscription();

    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
  });
});
