import { vi } from 'vitest';

export function stubPush(permission: NotificationPermission) {
  const listeners = new Set<(event: MessageEvent) => void>();
  const subscription = {
    endpoint: 'https://push.example.com/1',
    unsubscribe: vi.fn().mockResolvedValue(true),
    toJSON: () => ({ endpoint: 'https://push.example.com/1', keys: { p256dh: 'key', auth: 'auth' } }),
  };
  const pushManager = {
    subscribe: vi.fn().mockResolvedValue(subscription),
    getSubscription: vi.fn().mockResolvedValue(subscription),
  };
  const getRegistration = vi.fn().mockResolvedValue({ pushManager });
  const notification = { permission, requestPermission: vi.fn().mockResolvedValue('granted') };
  vi.stubGlobal('Notification', notification);
  vi.stubGlobal('PushManager', class {});
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      ready: Promise.resolve({ pushManager }),
      getRegistration,
      addEventListener: (_: string, listener: (event: MessageEvent) => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: (event: MessageEvent) => void) => listeners.delete(listener),
    },
  });
  const sendMessage = (data: unknown, ports: Pick<MessagePort, 'postMessage'>[] = []) =>
    listeners.forEach(listener => listener({ data, ports } as unknown as MessageEvent));
  return { subscription, pushManager, getRegistration, notification, sendMessage, listeners };
}

export function clearPushStubs() {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
}
