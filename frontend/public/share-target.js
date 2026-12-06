const SHARE_PATH = '/share-recipe';
const SHARE_CACHE = 'shared-recipe';
const SHARE_ENTRY = '/shared-recipe-content';
const SHARE_LOCK = 'shared-recipe';

async function receiveShare(request) {
  try {
    const content = new Response(await request.formData());
    content.headers.set('X-Share-Id', crypto.randomUUID());
    content.headers.set('X-Shared-At', String(Date.now()));
    await navigator.locks.request(SHARE_LOCK, async () => {
      const cache = await caches.open(SHARE_CACHE);
      await cache.put(SHARE_ENTRY, content);
    });
    return Response.redirect(new URL('/', self.location.origin).href, 303);
  } catch {
    return Response.redirect(new URL('/?share=failed', self.location.origin).href, 303);
  }
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== SHARE_PATH) return;
  event.respondWith(receiveShare(event.request));
});
