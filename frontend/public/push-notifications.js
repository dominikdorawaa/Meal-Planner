const ALWAYS_NOTIFY = !/Chrome|Firefox/.test(self.navigator.userAgent);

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

async function openImport(importId) {
  const [client] = await openWindows();
  const focused = client && await client.focus().catch(() => null);
  if (focused) focused.postMessage({ type: 'open-recipe-import', importId });
  else await self.clients.openWindow(`/recipes?import=${importId}`);
}

self.addEventListener('push', event => {
  if (event.data) event.waitUntil(showImportReady(event.data.json()));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openImport(event.notification.data.importId));
});
