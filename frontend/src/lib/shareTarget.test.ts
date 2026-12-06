import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installShareCache, shareRequestInit } from './shareFixtures';
import { loadSharedRecipe } from './sharedRecipe';

const ORIGIN = 'https://app.example.com';
type FetchHandler = (event: { request: Request; respondWith: (response: Promise<Response>) => void }) => void;
let handler: FetchHandler;

beforeEach(async () => {
  installShareCache();
  vi.resetModules();
  vi.stubGlobal('self', {
    location: { origin: ORIGIN },
    addEventListener: (_: string, listener: FetchHandler) => { handler = listener; },
  });
  const script = '../../public/share-target.js';
  await import(script);
});

afterEach(() => { vi.unstubAllGlobals(); });

function send(request: Request): Promise<Response> | undefined {
  let response: Promise<Response> | undefined;
  handler({ request, respondWith: answer => { response = answer; } });
  return response;
}

describe('share target service worker', () => {
  it('stores the shared file and opens the app', async () => {
    const init = shareRequestInit({ title: 'Omelette' }, [{ name: 'a.png', type: 'image/png' }]);
    const response = await send(new Request(`${ORIGIN}/share-recipe`, { method: 'POST', ...init }));

    expect(response?.status).toBe(303);
    expect(response?.headers.get('Location')).toBe(`${ORIGIN}/`);
    expect((await loadSharedRecipe())?.content).toMatchObject({ kind: 'photos', photos: [{ name: 'a.png', type: 'image/png' }] });
  });

  it('tells the app when the share could not be stored', async () => {
    const response = await send(new Request(`${ORIGIN}/share-recipe`, { method: 'POST', body: 'broken' }));

    expect(response?.headers.get('Location')).toBe(`${ORIGIN}/?share=failed`);
  });

  it('leaves other requests alone', () => {
    expect(send(new Request(`${ORIGIN}/share-recipe`))).toBeUndefined();
    expect(send(new Request(`${ORIGIN}/other`, { method: 'POST' }))).toBeUndefined();
    expect(send(new Request('https://api.example.com/share-recipe', { method: 'POST' }))).toBeUndefined();
  });
});
