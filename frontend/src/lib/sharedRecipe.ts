import { IMPORT_MAX_PHOTOS, IMPORT_PDF_MAX_BYTES } from './recipeImport';
import { normalizedLink } from './recipeSource';

export const SHARE_CACHE = 'shared-recipe';
export const SHARE_ENTRY = '/shared-recipe-content';
export const SHARE_LOCK = 'shared-recipe';
export const SHARE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const LINK_CAPTION_MAX_LENGTH = 200;

const CLAIM_KEY = 'mp_claimed_share';
const WEB_LINK = /https?:\/\/[^\s<>"]+/i;

export type TextContent = { kind: 'link'; url: string } | { kind: 'text'; text: string };
export type ImportContent = TextContent | { kind: 'photos'; photos: Blob[] } | { kind: 'pdf'; pdf: File };
export type ShareProblem = 'empty' | 'tooManyPhotos' | 'mixedFiles' | 'pdfTooLarge';

export interface SharedRecipe {
  id: string;
  content: ImportContent | { kind: 'invalid'; problem: ShareProblem };
}

function withoutTrailingPunctuation(link: string): string {
  const trimmed = link.replace(/[.,!?;:'”’»\]}]+$/, '');
  return trimmed.includes('(') ? trimmed : trimmed.replace(/\).*$/, '');
}

export function textContent(value: string): TextContent | null {
  const text = value.trim();
  if (!text) return null;
  const whole = normalizedLink(text);
  if (whole) return { kind: 'link', url: whole };
  const found = text.match(WEB_LINK)?.[0];
  const url = found ? normalizedLink(withoutTrailingPunctuation(found)) : null;
  if (found && url && text.replace(found, '').trim().length < LINK_CAPTION_MAX_LENGTH) return { kind: 'link', url };
  return { kind: 'text', text };
}

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function filesContent(files: File[]): SharedRecipe['content'] {
  const pdf = files.find(isPdf);
  if (pdf) {
    if (files.length > 1) return { kind: 'invalid', problem: 'mixedFiles' };
    return pdf.size > IMPORT_PDF_MAX_BYTES ? { kind: 'invalid', problem: 'pdfTooLarge' } : { kind: 'pdf', pdf };
  }
  return files.length > IMPORT_MAX_PHOTOS
    ? { kind: 'invalid', problem: 'tooManyPhotos' }
    : { kind: 'photos', photos: files };
}

export function sharedContent(form: FormData): SharedRecipe['content'] {
  const files = form.getAll('files').filter(entry => typeof entry !== 'string').filter(file => file.size > 0);
  if (files.length > 0) return filesContent(files);

  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };
  const title = field('title');
  const text = field('text');
  const url = field('url');
  const body = [text, text.includes(url) ? '' : url].filter(Boolean).join('\n');
  const content = textContent(body || title);
  if (!content) return { kind: 'invalid', problem: 'empty' };
  if (content.kind === 'text' && title && !content.text.includes(title)) {
    return { kind: 'text', text: `${title}\n${content.text}` };
  }
  return content;
}

function sharesSupported(): boolean {
  return 'caches' in globalThis && Boolean(navigator.locks);
}

async function withShareLock<T>(action: () => Promise<T>): Promise<T> {
  return navigator.locks.request(SHARE_LOCK, action);
}

async function storedShare(): Promise<{ id: string; response: Response } | null> {
  const cache = await caches.open(SHARE_CACHE);
  const response = await cache.match(SHARE_ENTRY);
  if (!response) return null;
  if (Date.now() - Number(response.headers.get('X-Shared-At')) > SHARE_MAX_AGE_MS) {
    await cache.delete(SHARE_ENTRY);
    return null;
  }
  return { id: response.headers.get('X-Share-Id') ?? '', response };
}

export async function loadSharedRecipe(): Promise<SharedRecipe | null> {
  if (!sharesSupported()) return null;
  const stored = await withShareLock(storedShare);
  return stored && { id: stored.id, content: sharedContent(await stored.response.formData()) };
}

export async function hasNewShare(): Promise<boolean> {
  if (!sharesSupported()) return false;
  const stored = await withShareLock(storedShare);
  return stored !== null && localStorage.getItem(CLAIM_KEY) !== stored.id;
}

export async function claimShare(id: string): Promise<'claimed' | 'alreadyClaimed' | 'gone'> {
  return withShareLock(async () => {
    if ((await storedShare())?.id !== id) return 'gone';
    if (localStorage.getItem(CLAIM_KEY) === id) return 'alreadyClaimed';
    localStorage.setItem(CLAIM_KEY, id);
    return 'claimed';
  });
}

export function releaseShare(id: string) {
  if (localStorage.getItem(CLAIM_KEY) === id) localStorage.removeItem(CLAIM_KEY);
}

export async function discardShare(id: string): Promise<void> {
  await withShareLock(async () => {
    if ((await storedShare())?.id === id) await (await caches.open(SHARE_CACHE)).delete(SHARE_ENTRY);
  });
}

export async function clearShares(): Promise<void> {
  if (sharesSupported()) await withShareLock(() => caches.delete(SHARE_CACHE));
}
