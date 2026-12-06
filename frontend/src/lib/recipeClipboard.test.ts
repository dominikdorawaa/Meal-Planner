import { afterEach, describe, expect, it } from 'vitest';
import { canReadClipboard, ClipboardBlockedError, readRecipeClipboard } from './recipeClipboard';

function copy(...items: Record<string, string>[]) {
  const read = async () => items.map(item => ({
    types: Object.keys(item),
    getType: async (type: string) => ({ type, text: async () => item[type] }),
  }));
  Object.defineProperty(navigator, 'clipboard', { value: { read }, configurable: true });
}

function failWith(error: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value: { read: () => Promise.reject(error) }, configurable: true });
}

afterEach(() => { Reflect.deleteProperty(navigator, 'clipboard'); });

describe('readRecipeClipboard', () => {
  it('prefers images over text', async () => {
    copy({ 'text/html': '<img>', 'image/png': 'photo' }, { 'text/plain': 'caption' });
    expect(canReadClipboard()).toBe(true);
    expect(await readRecipeClipboard()).toMatchObject({ kind: 'photos', photos: [{ type: 'image/png' }] });
  });

  it('reads text and link lists', async () => {
    copy({ 'text/plain': '3 eggs' });
    expect(await readRecipeClipboard()).toEqual({ kind: 'text', text: '3 eggs' });
    copy({ 'text/plain': ' ', 'text/uri-list': 'https://example.com/a' });
    expect(await readRecipeClipboard()).toEqual({ kind: 'link', url: 'https://example.com/a' });
  });

  it('tells an empty clipboard from a blocked one', async () => {
    copy();
    expect(await readRecipeClipboard()).toBeNull();
    failWith(new DOMException('No valid data', 'DataError'));
    expect(await readRecipeClipboard()).toBeNull();
    failWith(new DOMException('Denied', 'NotAllowedError'));
    await expect(readRecipeClipboard()).rejects.toThrow(ClipboardBlockedError);
  });
});
