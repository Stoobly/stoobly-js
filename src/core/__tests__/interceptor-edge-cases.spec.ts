import {jest} from '@jest/globals';

import {
  MATCH_RULES,
  PROXY_MODE,
  REQUEST_SEQUENCE_ID,
  REWRITE_RULES,
  SCENARIO_KEY,
} from '@constants/custom_headers';
import {InterceptMode, RequestParameter} from '@constants/intercept';
import {Interceptor} from '@core/interceptor';

const decodeBase64 = (value: string) =>
  JSON.parse(Buffer.from(value, 'base64').toString('utf-8'));

describe('Interceptor edge cases', () => {
  const originalFetch = Interceptor.originalFetch;
  const fetchMock = jest.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(new Response(null, {status: 200}))
  );

  let interceptor: Interceptor;

  const headersOfCall = (index: number) =>
    (fetchMock.mock.calls[index][1]?.headers ?? {}) as Record<string, string>;

  beforeAll(() => {
    Interceptor.originalFetch = fetchMock as unknown as typeof window.fetch;
  });

  afterAll(() => {
    Interceptor.originalFetch = originalFetch;
  });

  beforeEach(() => {
    fetchMock.mockClear();
  });

  afterEach(() => {
    interceptor?.disable();
  });

  describe('invalid InterceptorUrl', () => {
    test('throws with the index of the invalid entry', () => {
      interceptor = new Interceptor({
        urls: ['https://ok.com', {pattern: 123 as any}],
      });
      expect(() => interceptor.enable()).toThrow(
        "Invalid InterceptorUrl at index 1: 'pattern' must be a string or RegExp"
      );
    });

    test('throws when urls passed to enable() are invalid', () => {
      interceptor = new Interceptor({urls: []});
      expect(() => interceptor.enable({urls: [{} as any]})).toThrow(
        'Invalid InterceptorUrl at index 0'
      );
    });

    test('accepts an empty url list and intercepts nothing', async () => {
      interceptor = new Interceptor({urls: [], scenarioKey: 'k'});
      interceptor.enable();

      await fetch('https://docs.stoobly.com/api');
      expect(headersOfCall(0)[SCENARIO_KEY]).toBeUndefined();
    });
  });

  describe('fetch input types', () => {
    const url = 'https://docs.stoobly.com/api/users';

    beforeEach(() => {
      interceptor = new Interceptor({urls: [url], scenarioKey: 'k'});
      interceptor.enable();
    });

    test('matches a Request object by its url', async () => {
      await fetch(new Request(url));
      expect(headersOfCall(0)[SCENARIO_KEY]).toBe('k');
    });

    test('uses the Request method for the sequence id scope', async () => {
      await fetch(new Request(url, {method: 'POST'}));
      await fetch(new Request(url, {method: 'POST'}));
      await fetch(new Request(url));

      expect(headersOfCall(0)[REQUEST_SEQUENCE_ID]).toBe('0');
      expect(headersOfCall(1)[REQUEST_SEQUENCE_ID]).toBe('1');
      // GET has its own counter
      expect(headersOfCall(2)[REQUEST_SEQUENCE_ID]).toBe('0');
    });

    test('init.method takes precedence over the Request method', async () => {
      await fetch(new Request(url, {method: 'POST'}), {method: 'PUT'});
      await fetch(url, {method: 'PUT'});

      expect(headersOfCall(1)[REQUEST_SEQUENCE_ID]).toBe('1');
    });

    test('matches a URL object', async () => {
      await fetch(new URL(url));
      expect(headersOfCall(0)[SCENARIO_KEY]).toBe('k');
    });

    test('preserves headers passed in init', async () => {
      await fetch(url, {headers: {Authorization: 'Bearer x'}});
      expect(headersOfCall(0)).toEqual(
        expect.objectContaining({
          Authorization: 'Bearer x',
          [SCENARIO_KEY]: 'k',
        })
      );
    });
  });

  describe('global and sticky RegExp patterns', () => {
    test('matches every request with a global RegExp', async () => {
      interceptor = new Interceptor({
        urls: [/docs\.stoobly\.com\/api/g],
        scenarioKey: 'k',
      });
      interceptor.enable();

      await fetch('https://docs.stoobly.com/api/a');
      await fetch('https://docs.stoobly.com/api/b');
      await fetch('https://docs.stoobly.com/api/c');

      expect([0, 1, 2].map((i) => headersOfCall(i)[SCENARIO_KEY])).toEqual([
        'k',
        'k',
        'k',
      ]);
    });

    test('matches every request with a sticky RegExp', async () => {
      interceptor = new Interceptor({
        urls: [/https:\/\/docs\.stoobly\.com/y],
        scenarioKey: 'k',
      });
      interceptor.enable();

      await fetch('https://docs.stoobly.com/a');
      await fetch('https://docs.stoobly.com/b');

      expect([0, 1].map((i) => headersOfCall(i)[SCENARIO_KEY])).toEqual([
        'k',
        'k',
      ]);
    });
  });

  describe('enable/disable lifecycle', () => {
    test('disable() restores the original fetch', () => {
      interceptor = new Interceptor({urls: ['https://x.com']});
      interceptor.enable();
      expect(window.fetch).not.toBe(fetchMock);

      interceptor.disable();
      expect(window.fetch).toBe(fetchMock);
    });

    test('withDefaultSettings() resets fluent headers to constructor settings', async () => {
      const url = 'https://docs.stoobly.com/api';
      interceptor = new Interceptor({urls: [url], mode: InterceptMode.mock});
      interceptor.enable();
      interceptor.withScenarioKey('fluent').withInterceptModeRecord();

      interceptor.withDefaultSettings();
      await fetch(url);

      expect(headersOfCall(0)[SCENARIO_KEY]).toBeUndefined();
      expect(headersOfCall(0)[PROXY_MODE]).toBe(InterceptMode.mock);
    });
  });

  describe('rule encoding', () => {
    const url = 'https://docs.stoobly.com/api';
    const matchRules = [
      {modes: [InterceptMode.mock], components: RequestParameter.Header},
    ];
    const rewriteRules = [
      {
        parameterRules: [
          {type: RequestParameter.Header, name: 'X-Name', value: 'café ✓ 日本'},
        ],
        urlRules: [{path: '/über'}],
      },
    ];

    function captureHeaders() {
      interceptor = new Interceptor({
        urls: [{pattern: url, matchRules, rewriteRules}],
      });
      interceptor.enable();
      return fetch(url).then(() => headersOfCall(0));
    }

    test('encodes non-ASCII rewrite rules as UTF-8 base64', async () => {
      const headers = await captureHeaders();

      expect(decodeBase64(headers[REWRITE_RULES])).toEqual([
        {
          parameter_rules: rewriteRules[0].parameterRules,
          url_rules: rewriteRules[0].urlRules,
        },
      ]);
      expect(decodeBase64(headers[MATCH_RULES])).toEqual(matchRules);
    });

    test('browser btoa fallback produces the same encoding as Buffer', async () => {
      const expected = await captureHeaders();
      interceptor.disable();
      fetchMock.mockClear();

      const originalBuffer = (globalThis as any).Buffer;
      const btoaSpy = jest.spyOn(globalThis, 'btoa');
      (globalThis as any).Buffer = undefined;
      let headers: Record<string, string>;
      let btoaCalls: number;
      try {
        headers = await captureHeaders();
      } finally {
        (globalThis as any).Buffer = originalBuffer;
        btoaCalls = btoaSpy.mock.calls.length;
        btoaSpy.mockRestore();
      }

      expect(btoaCalls).toBeGreaterThan(0);

      expect(headers[REWRITE_RULES]).toBe(expected[REWRITE_RULES]);
      expect(headers[MATCH_RULES]).toBe(expected[MATCH_RULES]);
    });

    test('omits rewrite rule keys that are not set', async () => {
      interceptor = new Interceptor({
        urls: [{pattern: url, rewriteRules: [{urlRules: [{path: '/a'}]}]}],
      });
      interceptor.enable();
      await fetch(url);

      expect(decodeBase64(headersOfCall(0)[REWRITE_RULES])).toEqual([
        {url_rules: [{path: '/a'}]},
      ]);
    });
  });
});
