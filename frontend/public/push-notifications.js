const ALWAYS_NOTIFY = !/Chrome|Firefox/.test(self.navigator.userAgent);

const ANSWER_TIMEOUT_MS = 2000;

function openWindows() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}

async function showImportReady({ title, body, import_id: importId }) {
  const windows = await openWindows();
  if (!ALWAYS_NOTIFY && windows.some(client => client.visibilityState === 'visible')) return;
  await self.registration.showNotification(title, {
    body,
    tag: importId,
    icon: '/pwa-192x192.png',
    data: { importId },
  });
}

function openInRunningApp(client, importId) {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    const finish = opened => {
      clearTimeout(timer);
      port1.close();
      resolve(opened);
    };
    const timer = setTimeout(() => finish(false), ANSWER_TIMEOUT_MS);
    port1.onmessage = () => finish(true);
    client.postMessage({ type: 'open-recipe-import', importId }, [port2]);
  });
}

async function openImport(importId) {
  const link = `/recipes?import=${importId}`;
  const [client] = await openWindows();
  const focused = client && await client.focus().catch(() => null);
  if (!focused) return self.clients.openWindow(link);
  if (await openInRunningApp(focused, importId)) return;
  await focused.navigate(link).catch(() => self.clients.openWindow(link));
}

self.addEventListener('push', event => {
  if (event.data) event.waitUntil(showImportReady(event.data.json()));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openImport(event.notification.data.importId));
});
