import { vi } from 'vitest';
import { SHARE_CACHE, SHARE_ENTRY } from './sharedRecipe';

export interface SharedFile {
  name: string;
  type: string;
  body?: string;
}

const NODE_BUFFER: string = 'node:buffer';
const { File: NodeFile } = await import(NODE_BUFFER);
const BOUNDARY = 'share-boundary';

export function shareRequestInit(fields: Record<string, string>, files: SharedFile[] = []) {
  const parts = [
    ...Object.entries(fields).map(([name, value]) => `Content-Disposition: form-data; name="${name}"\r\n\r\n${value}`),
    ...files.map(file =>
      `Content-Disposition: form-data; name="files"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n${file.body ?? 'content'}`),
    ...(files.length === 0 ? ['Content-Disposition: form-data; name="unused"\r\n\r\n'] : []),
  ];
  return {
    body: `${parts.map(part => `--${BOUNDARY}\r\n${part}\r\n`).join('')}--${BOUNDARY}--\r\n`,
    headers: { 'Content-Type': `multipart/form-data; boundary=${BOUNDARY}` },
  };
}

export function installShareCache() {
  const stores = new Map<string, Map<string, Response>>();
  let lastLock: Promise<unknown> = Promise.resolve();
  const locks = {
    request: (_: string, action: () => Promise<unknown>) => {
      const result = lastLock.then(action);
      lastLock = result.catch(() => undefined);
      return result;
    },
  };
  vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: locks } }));
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      const entries = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, entries);
      return {
        match: async (key: string) => entries.get(key)?.clone(),
        put: async (key: string, response: Response) => { entries.set(key, response); },
        delete: async (key: string) => entries.delete(key),
      };
    },
    delete: async (name: string) => stores.delete(name),
  });
}

let shareCount = 0;

export async function storeShare(fields: Record<string, string>, files: SharedFile[] = [], sharedAt = Date.now()) {
  const { body, headers } = shareRequestInit(fields, files);
  const id = `share-${++shareCount}`;
  const response = new Response(body, { headers: { ...headers, 'X-Share-Id': id, 'X-Shared-At': String(sharedAt) } });
  await (await caches.open(SHARE_CACHE)).put(SHARE_ENTRY, response);
  return id;
}
