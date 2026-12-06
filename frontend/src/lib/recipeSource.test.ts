import { describe, expect, it } from 'vitest';
import { isWebLink, normalizedLink, RECIPE_SOURCE_MAX_LENGTH, sourceHost } from './recipeSource';

describe('recipe source links', () => {
  it('accepts only http and https links with a host', () => {
    expect(isWebLink('https://www.kwestiasmaku.com/przepis')).toBe(true);
    expect(isWebLink('  http://aniagotuje.pl  ')).toBe(true);
    expect(isWebLink('javascript:alert(1)')).toBe(false);
    expect(isWebLink('ftp://example.com/file')).toBe(false);
    expect(isWebLink('kwestiasmaku.com')).toBe(false);
    expect(isWebLink('https://example.com/a b')).toBe(false);
    expect(isWebLink(`https://example.com/${'a'.repeat(RECIPE_SOURCE_MAX_LENGTH)}`)).toBe(false);
  });

  it('turns pasted text into a link when it is only an address', () => {
    expect(normalizedLink(' https://aniagotuje.pl/przepis/zurek ')).toBe('https://aniagotuje.pl/przepis/zurek');
    expect(normalizedLink('www.kwestiasmaku.com/przepis/omlet')).toBe('https://www.kwestiasmaku.com/przepis/omlet');
    expect(normalizedLink('kwestiasmaku.com')).toBe('https://kwestiasmaku.com');
    expect(normalizedLink('')).toBeNull();
    expect(normalizedLink('2 jajka i mleko')).toBeNull();
    expect(normalizedLink('Smacznego.')).toBeNull();
    expect(normalizedLink('mailto:cook@example.com')).toBeNull();
    expect(normalizedLink('cook@example.com')).toBeNull();
    expect(normalizedLink(`https://example.com/${'a'.repeat(RECIPE_SOURCE_MAX_LENGTH)}`)).toBeNull();
  });

  it('shows the domain of a source without www', () => {
    expect(sourceHost('https://www.Kwestiasmaku.com/przepis')).toBe('kwestiasmaku.com');
    expect(sourceHost('https://aniagotuje.pl')).toBe('aniagotuje.pl');
    expect(sourceHost('not a link')).toBeNull();
  });
});
