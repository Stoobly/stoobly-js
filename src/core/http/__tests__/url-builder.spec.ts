import {describe, expect, it} from '@jest/globals';

import {UrlBuilder} from '../url-builder';

describe('UrlBuilder', () => {
  describe('withPath()', () => {
    it('uses the first path as the base url', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost:4200');
      expect(builder.url).toBe('http://localhost:4200');
    });

    it('joins paths with a single slash', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost:4200');
      builder.withPath('settings');
      builder.withPath('summary');
      expect(builder.url).toBe('http://localhost:4200/settings/summary');
    });

    it('does not double slashes when the base ends with a slash', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost:4200/');
      builder.withPath('settings');
      expect(builder.url).toBe('http://localhost:4200/settings');
    });

    it('does not double slashes when the path starts with a slash', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost:4200');
      builder.withPath('/settings');
      expect(builder.url).toBe('http://localhost:4200/settings');
    });

    it('does not double slashes when both sides have a slash', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost:4200/');
      builder.withPath('/settings');
      expect(builder.url).toBe('http://localhost:4200/settings');
    });
  });

  describe('join()', () => {
    it('joins any number of segments', () => {
      expect(new UrlBuilder().join('a', 'b', '/c', 'd')).toBe('a/b/c/d');
    });

    it('returns the first segment when given one', () => {
      expect(new UrlBuilder().join('a')).toBe('a');
    });
  });

  describe('search()', () => {
    it('starts the query string with ? then uses &', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost:4200/settings');
      builder.search('a', '1').search('b', '2');
      expect(builder.url).toBe('http://localhost:4200/settings?a=1&b=2');
    });

    it('skips undefined and null values', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost');
      builder
        .search('a', undefined as any)
        .search('b', null as any)
        .search('c', '3');
      expect(builder.url).toBe('http://localhost?c=3');
    });

    it('keeps empty strings', () => {
      const builder = new UrlBuilder();
      builder.withPath('http://localhost');
      builder.search('a', '');
      expect(builder.url).toBe('http://localhost?a=');
    });
  });
});
