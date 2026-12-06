import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installShareCache, storeShare } from './shareFixtures';
import {
  claimShare,
  clearShares,
  discardShare,
  hasNewShare,
  loadSharedRecipe,
  releaseShare,
  SHARE_LOCK,
  SHARE_MAX_AGE_MS,
  textContent,
} from './sharedRecipe';

beforeEach(installShareCache);
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('textContent', () => {
  it.each([
    ['example.com/omelette', 'https://example.com/omelette'],
    ['Watch this! https://vm.tiktok.com/abc/ #food', 'https://vm.tiktok.com/abc/'],
    ['Recipe (https://example.com/omelette).', 'https://example.com/omelette'],
    ['See https://example.com/Omelette_(dish)', 'https://example.com/Omelette_(dish)'],
  ])('reads %s as a link', (text, url) => {
    expect(textContent(text)).toEqual({ kind: 'link', url });
  });

  it('reads a long description with a link as recipe text', () => {
    const recipe = `${'a'.repeat(200)} https://example.com`;
    expect(textContent(recipe)).toEqual({ kind: 'text', text: recipe });
    expect(textContent(`${'a'.repeat(199)} https://example.com`)?.kind).toBe('link');
  });

  it('ignores blank text', () => {
    expect(textContent(' \n ')).toBeNull();
  });
});

describe('shared recipe storage', () => {
  it('adds the title to recipe text but not to links', async () => {
    await storeShare({ title: 'Omelette', text: '3 eggs' });
    expect((await loadSharedRecipe())?.content).toEqual({ kind: 'text', text: 'Omelette\n3 eggs' });
    await storeShare({ title: 'a'.repeat(300), url: 'https://example.com/omelette' });
    expect((await loadSharedRecipe())?.content).toEqual({ kind: 'link', url: 'https://example.com/omelette' });
    await storeShare({ title: 'https://example.com/only-title' });
    expect((await loadSharedRecipe())?.content).toEqual({ kind: 'link', url: 'https://example.com/only-title' });
  });

  it('uses only the file when text comes with it', async () => {
    await storeShare({ text: 'https://example.com' }, [{ name: 'a.png', type: 'image/png' }]);
    expect((await loadSharedRecipe())?.content.kind).toBe('photos');
  });

  it('forgets shares older than a day', async () => {
    await storeShare({ text: '3 eggs' }, [], Date.now() - SHARE_MAX_AGE_MS - 1);
    expect(await hasNewShare()).toBe(false);
    expect(await loadSharedRecipe()).toBeNull();
  });

  it('lets each share start by itself only once', async () => {
    const id = await storeShare({ text: '3 eggs' });
    expect(await hasNewShare()).toBe(true);
    expect(await Promise.all([claimShare(id), claimShare(id)])).toEqual(['claimed', 'alreadyClaimed']);
    expect(await hasNewShare()).toBe(false);
    releaseShare('other');
    expect(await hasNewShare()).toBe(false);
    releaseShare(id);
    expect(await hasNewShare()).toBe(true);
  });

  it('never discards a newer share', async () => {
    const old = await storeShare({ text: 'old' });
    const current = await storeShare({ text: 'new' });
    await discardShare(old);
    expect((await loadSharedRecipe())?.id).toBe(current);
    await discardShare(current);
    expect(await loadSharedRecipe()).toBeNull();
  });

  it('keeps a share that arrives while the previous one is being discarded', async () => {
    const old = await storeShare({ text: 'old' });
    const discarding = discardShare(old);
    const arriving = navigator.locks.request(SHARE_LOCK, () => storeShare({ text: 'new' }));
    await discarding;

    expect((await loadSharedRecipe())?.id).toBe(await arriving);
    expect(await claimShare(old)).toBe('gone');
  });

  it('clears everything on request and works without cache support', async () => {
    await storeShare({ text: '3 eggs' });
    await clearShares();
    expect(await loadSharedRecipe()).toBeNull();
    vi.unstubAllGlobals();
    await clearShares();
    expect(await hasNewShare()).toBe(false);
  });
});
