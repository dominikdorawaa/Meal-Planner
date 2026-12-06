import { textContent, type ImportContent } from './sharedRecipe';

export class ClipboardBlockedError extends Error {}

export function canReadClipboard(): boolean {
  return typeof navigator.clipboard?.read === 'function' || typeof navigator.clipboard?.readText === 'function';
}

async function readContent(): Promise<ImportContent | null> {
  if (typeof navigator.clipboard.read !== 'function') return textContent(await navigator.clipboard.readText());
  const items = await navigator.clipboard.read();
  const photos: Blob[] = [];
  for (const item of items) {
    const type = item.types.find(candidate => candidate.startsWith('image/'));
    if (type) photos.push(await item.getType(type));
  }
  if (photos.length > 0) return { kind: 'photos', photos };
  for (const type of ['text/plain', 'text/uri-list']) {
    const item = items.find(candidate => candidate.types.includes(type));
    const content = item ? textContent(await (await item.getType(type)).text()) : null;
    if (content) return content;
  }
  return null;
}

export async function readRecipeClipboard(): Promise<ImportContent | null> {
  try {
    return await readContent();
  } catch (error) {
    if ((error as { name?: unknown } | null)?.name === 'DataError') return null;
    throw new ClipboardBlockedError('Clipboard is not available');
  }
}
