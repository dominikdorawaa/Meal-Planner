export const RECIPE_SOURCE_MAX_LENGTH = 2048;

const WEB_SCHEMES = new Set(['http:', 'https:']);
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const BARE_DOMAIN = /^[^\s/:@]+\.[a-z]{2,}(?:[/?#]\S*)?$/i;

function parsed(value: string): URL | null {
  try {
    const url = new URL(value);
    return WEB_SCHEMES.has(url.protocol) && url.hostname ? url : null;
  } catch {
    return null;
  }
}

export function isWebLink(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= RECIPE_SOURCE_MAX_LENGTH && !/\s/.test(trimmed) && parsed(trimmed) !== null;
}

export function normalizedLink(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.length > RECIPE_SOURCE_MAX_LENGTH) return null;
  if (SCHEME.test(trimmed)) return isWebLink(trimmed) ? trimmed : null;
  return BARE_DOMAIN.test(trimmed) && isWebLink(`https://${trimmed}`) ? `https://${trimmed}` : null;
}

export function sourceHost(value: string): string | null {
  const url = isWebLink(value) ? parsed(value.trim()) : null;
  return url ? url.hostname.replace(/^www\./i, '') : null;
}
