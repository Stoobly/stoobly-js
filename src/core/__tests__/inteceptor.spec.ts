import {jest} from '@jest/globals';
import {SpiedFunction} from 'jest-mock';

import {INTERCEPT_ACTIVE, MATCH_RULES, MOCK_POLICY, OPENAPI_SPECIFICATION_PATH, OVERWRITE_ID, PROXY_MODE, PUBLIC_DIRECTORY_PATH, RECORD_ORDER, RECORD_POLICY, RECORD_STRATEGY, REQUEST_SEQUENCE_ID, RESPONSE_FIXTURES_PATH, REWRITE_RULES, SCENARIO_CREATE_IF_MISSING, SCENARIO_KEY, SCENARIO_NAME, SESSION_ID, TEST_POLICY, TEST_STRATEGY, TEST_TITLE} from '@constants/custom_headers';
import {InterceptMode, MockPolicy, RecordOrder, RecordPolicy, RecordStrategy, RequestParameter, TestPolicy, TestStrategy} from '@constants/intercept';
import {Interceptor} from '@core/interceptor';

function getFetchInitForUrl(
  fetchMock: jest.Mock,
  url: string
): RequestInit | undefined {
  const call = fetchMock.mock.calls.find(
    (c: unknown) => (c as unknown as [string, RequestInit?])[0] === url
  );
  return (call as unknown as [string, RequestInit?])?.[1];
}

function getFetchHeadersForUrl(
  fetchMock: jest.Mock,
  url: string
): Record<string, string> {
  const init = getFetchInitForUrl(fetchMock, url) ?? {};
  return (init as {headers?: Record<string, string>}).headers ?? {};
}

describe('Interceptor', () => {
  const scenarioKey = 'test-key';
  const scenarioName = 'test-scenario-name';
  const sessionId = 'test-session';
  const testTitle = 'sample-test';
  const allowedOrigin = 'https://docs.stoobly.com';
  const notAllowedOrigin = 'https://example.com';

  let interceptor: Interceptor;

  describe('fetch', () => {
    const allowedUrl = `${allowedOrigin}/test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        await fetch(allowedUrl);
      });

      test(`adds '${SCENARIO_KEY}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SCENARIO_KEY]: scenarioKey,
          }),
        });
      });

      test(`adds '${SESSION_ID}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SESSION_ID]: expect.any(String),
          }),
        });
      });

      test(`adds '${TEST_TITLE}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [TEST_TITLE]: testTitle,
          }),
        });
      });
    });

    describe('when RegExp matching', () => {
      beforeAll(async () => {
        interceptor = new Interceptor({
          scenarioKey,
          sessionId,
          urls: [{ pattern: new RegExp(`${allowedOrigin}/.*`) }],
        });
        interceptor.withTestTitle(testTitle);
        await interceptor.apply();

        await fetch(allowedUrl);
      });

      test(`adds '${SCENARIO_KEY}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SCENARIO_KEY]: scenarioKey,
          }),
        });
      });

      test(`adds '${SESSION_ID}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SESSION_ID]: expect.any(String),
          }),
        });
      });

      test(`adds '${TEST_TITLE}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [TEST_TITLE]: testTitle,
          }),
        });
      });
    });

    describe('when urls is (string | RegExp)[] for backward compatibility', () => {
      beforeAll(async () => {
        interceptor = new Interceptor({
          scenarioKey,
          sessionId,
          urls: [allowedUrl, new RegExp(`${allowedOrigin}/other`)],
        });
        interceptor.withTestTitle(testTitle);
        await interceptor.apply();

        await fetch(allowedUrl);
      });

      test(`adds headers when url matches string pattern`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SCENARIO_KEY]: scenarioKey,
          }),
        });
      });
    });

    describe('when urls is a mixed array of strings/RegExp and InterceptorUrl objects', () => {
      const otherUrl = `${allowedOrigin}/other`;
      const matchRules = [{modes: [InterceptMode.develop], components: RequestParameter.Header}];

      beforeAll(async () => {
        interceptor = new Interceptor({
          scenarioKey,
          sessionId,
          urls: [
            allowedUrl, // string
            new RegExp(`${allowedOrigin}/regexp`), // RegExp
            {pattern: otherUrl, matchRules}, // InterceptorUrl
          ],
        });
        interceptor.withTestTitle(testTitle);
        await interceptor.apply();

        await fetch(allowedUrl);
        await fetch(otherUrl);
      });

      test(`adds headers when url matches string pattern`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SCENARIO_KEY]: scenarioKey,
          }),
        });
      });

      test(`adds matchRules header when url matches InterceptorUrl pattern`, async () => {
        const headers = getFetchHeadersForUrl(fetchMock, otherUrl);
        const encoded = headers[MATCH_RULES];
        expect(encoded).toBeDefined();
        const decoded = JSON.parse(
          Buffer.from(encoded!, 'base64').toString('utf-8')
        );
        expect(decoded).toEqual(matchRules);
      });
    });

    describe('when not allowed', () => {
      const notAllowedUrl = `${notAllowedOrigin}/test`;

      beforeAll(async () => {
        interceptor = new Interceptor({
          scenarioKey,
          sessionId,
          urls: [{ pattern: allowedUrl }], // Only allow the original URL, not the notAllowedUrl
        });
        interceptor.withTestTitle(testTitle);
        await interceptor.apply();

        await fetch(notAllowedUrl);
      });

      test(`headers not added`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(notAllowedUrl, undefined);
      });
    });

    describe('deactivate', () => {
      beforeAll(async () => {
        fetchMock.mockClear();
        interceptor.clear();

        await fetch(allowedUrl);
      });

      test(`does not add '${SCENARIO_KEY}' header to fetch requests`, async () => {
        expect(fetchMock).not.toHaveBeenCalledWith(SCENARIO_KEY, scenarioKey);
      });

      test(`does not add '${SESSION_ID}' header to fetch requests`, async () => {
        expect(fetchMock).not.toHaveBeenCalledWith(
          SESSION_ID,
          expect.any(String)
        );
      });
    });
  });

  describe('fetch with scenarioName', () => {
    const allowedUrl = `${allowedOrigin}/test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioName,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        await fetch(allowedUrl);
      });

      test(`adds '${SCENARIO_NAME}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SCENARIO_NAME]: scenarioName,
            [SCENARIO_CREATE_IF_MISSING]: '1',
          }),
        });
      });

      test(`does not add '${SCENARIO_KEY}' header when using scenarioName`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.not.objectContaining({
            [SCENARIO_KEY]: expect.anything(),
          }),
        });
      });

      test(`adds '${SESSION_ID}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [SESSION_ID]: expect.any(String),
          }),
        });
      });

      test(`adds '${TEST_TITLE}' header to fetch requests`, async () => {
        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [TEST_TITLE]: testTitle,
          }),
        });
      });
    });
  });

  describe('fetch with matchRules and mock settings', () => {
    const allowedUrl = `${allowedOrigin}/test`;
    const matchRules = [
      {modes: [InterceptMode.develop], components: RequestParameter.Header},
    ];

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{pattern: allowedUrl, matchRules}],
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        await fetch(allowedUrl);
      });

      test(`adds '${MATCH_RULES}' header with base64-encoded JSON to fetch requests`, () => {
        expect(fetchMock).toHaveBeenCalledWith(
          allowedUrl,
          expect.objectContaining({
            headers: expect.objectContaining({
              [MATCH_RULES]: expect.any(String),
            }),
          })
        );
        const headers = getFetchHeadersForUrl(fetchMock, allowedUrl);
        const encoded = headers[MATCH_RULES];
        const decoded = JSON.parse(
          Buffer.from(encoded!, 'base64').toString('utf-8')
        );
        expect(decoded).toEqual(matchRules);
      });
    });

    describe('when multiple URLs share mock settings', () => {
      const usersUrl = `${allowedOrigin}/api/users`;
      const postsUrl = `${allowedOrigin}/api/posts`;
      const usersMatchRules = [
        {modes: [InterceptMode.develop], components: RequestParameter.Header},
      ];
      const postsRewriteRules = [{urlRules: [{path: '/posts-rewritten'}]}];
      const publicDirectoryPath = '/shared-public';
      const responseFixturesPath = '/shared-fixtures';
      const openApiSpecificationPath = '/shared-openapi.yaml';

      beforeAll(async () => {
        await interceptor.apply({
          mode: InterceptMode.mock,
          publicDirectoryPath,
          responseFixturesPath,
          openApiSpecificationPath,
          urls: [
            {
              pattern: new RegExp(`${allowedOrigin}/api/users`),
              matchRules: usersMatchRules,
            },
            {
              pattern: new RegExp(`${allowedOrigin}/api/posts`),
              rewriteRules: postsRewriteRules,
            },
          ],
        });
      });

      test('request to /api/users receives headers from matching InterceptorUrl only', async () => {
        await fetch(usersUrl);

        const reqHeaders = getFetchHeadersForUrl(fetchMock, usersUrl);

        expect(reqHeaders[MATCH_RULES]).toBeDefined();
        expect(JSON.parse(Buffer.from(reqHeaders[MATCH_RULES], 'base64').toString('utf-8'))).toEqual(
          usersMatchRules
        );
        expect(reqHeaders[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
        expect(reqHeaders[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
        expect(reqHeaders[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);
        expect(reqHeaders[REWRITE_RULES]).toBeUndefined();
      });

      test('request to /api/posts receives headers from matching InterceptorUrl only', async () => {
        await fetch(postsUrl);

        const reqHeaders = getFetchHeadersForUrl(fetchMock, postsUrl);

        expect(reqHeaders[REWRITE_RULES]).toBeDefined();
        expect(JSON.parse(Buffer.from(reqHeaders[REWRITE_RULES], 'base64').toString('utf-8'))).toEqual([
          {url_rules: [{path: '/posts-rewritten'}]},
        ]);
        expect(reqHeaders[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
        expect(reqHeaders[MATCH_RULES]).toBeUndefined();
        expect(reqHeaders[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
        expect(reqHeaders[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);
      });
    });
  });

  describe('fetch with rewriteRules', () => {
    const allowedUrl = `${allowedOrigin}/test`;
    const rewriteRules = [{urlRules: [{path: '/new-path'}]}];

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{pattern: allowedUrl, rewriteRules}],
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        await fetch(allowedUrl);
      });

      test(`adds '${REWRITE_RULES}' header with base64-encoded JSON to fetch requests`, () => {
        expect(fetchMock).toHaveBeenCalledWith(
          allowedUrl,
          expect.objectContaining({
            headers: expect.objectContaining({
              [REWRITE_RULES]: expect.any(String),
            }),
          })
        );
        const headers = getFetchHeadersForUrl(fetchMock, allowedUrl);
        const encoded = headers[REWRITE_RULES];
        const decoded = JSON.parse(
          Buffer.from(encoded!, 'base64').toString('utf-8')
        );
        expect(decoded).toEqual([{url_rules: [{path: '/new-path'}]}]);
      });
    });
  });

  describe('fetch without matchRules', () => {
    const allowedUrl = `${allowedOrigin}/test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{pattern: allowedUrl}],
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        await fetch(allowedUrl);
      });

      test(`does not add '${MATCH_RULES}' header when urls have no matchRules`, () => {
        const headers = getFetchHeadersForUrl(fetchMock, allowedUrl);
        expect(headers[MATCH_RULES]).toBeUndefined();
      });
    });
  });

  describe('fetch without rewriteRules', () => {
    const allowedUrl = `${allowedOrigin}/test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{pattern: allowedUrl}],
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        await fetch(allowedUrl);
      });

      test(`does not add '${REWRITE_RULES}' header when urls have no rewriteRules`, () => {
        const headers = getFetchHeadersForUrl(fetchMock, allowedUrl);
        expect(headers[REWRITE_RULES]).toBeUndefined();
      });
    });
  });

  describe('XMLHttpRequest.prototype.open', () => {
    const allowedUrl = `${allowedOrigin}/test`;

    const originalXMLHttpRequestOpen: typeof XMLHttpRequest.prototype.open =
      XMLHttpRequest.prototype.open;
    let setRequestHeaderMock: SpiedFunction<
      (name: string, value: string) => void
    >;
    let xhrInterceptor: Interceptor;

    beforeAll(() => {
      xhrInterceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      xhrInterceptor.withTestTitle(testTitle);
    });

    afterAll(() => {
      XMLHttpRequest.prototype.open = originalXMLHttpRequestOpen;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        await xhrInterceptor.apply();

        const xhr = new XMLHttpRequest();
        setRequestHeaderMock = jest.spyOn(xhr, 'setRequestHeader');
        xhr.open('GET', allowedUrl);
        // Manually trigger readyState change to OPENED (1)
        Object.defineProperty(xhr, 'readyState', { value: 1, writable: true });
        xhr.dispatchEvent(new Event('readystatechange'));
      });

      test(`adds '${SCENARIO_KEY}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(
          SCENARIO_KEY,
          scenarioKey
        );
      });

      test(`adds '${SESSION_ID}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(
          SESSION_ID,
          expect.any(String)
        );
      });

      test(`adds '${TEST_TITLE}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(TEST_TITLE, testTitle);
      });
    });

    describe('when RegExp matching', () => {
      beforeAll(async () => {
        xhrInterceptor = new Interceptor({
          scenarioKey,
          sessionId,
          urls: [{ pattern: new RegExp(`${allowedOrigin}/.*`) }],
        });
        xhrInterceptor.withTestTitle(testTitle);
        await xhrInterceptor.apply();

        const xhr = new XMLHttpRequest();
        setRequestHeaderMock = jest.spyOn(xhr, 'setRequestHeader');
        xhr.open('GET', allowedUrl);
        // Manually trigger readyState change to OPENED (1)
        Object.defineProperty(xhr, 'readyState', { value: 1, writable: true });
        xhr.dispatchEvent(new Event('readystatechange'));
      });

      test(`adds '${SCENARIO_KEY}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(
          SCENARIO_KEY,
          scenarioKey
        );
      });

      test(`adds '${SESSION_ID}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(
          SESSION_ID,
          expect.any(String)
        );
      });

      test(`adds '${TEST_TITLE}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(TEST_TITLE, testTitle);
      });
    });

    describe('when not allowed', () => {
      const notAllowedUrl = `${notAllowedOrigin}/test`;

      beforeAll(async () => {
        xhrInterceptor = new Interceptor({
          scenarioKey,
          sessionId,
          urls: [{ pattern: allowedUrl }], // Only allow the original URL, not the notAllowedUrl
        });
        xhrInterceptor.withTestTitle(testTitle);
        await xhrInterceptor.apply();

        const xhr = new XMLHttpRequest();
        setRequestHeaderMock = jest.spyOn(xhr, 'setRequestHeader');
        xhr.open('GET', notAllowedUrl);
        xhr.dispatchEvent(new Event('readystatechange'));
      });

      test(`headers not added`, async () => {
        expect(setRequestHeaderMock).not.toHaveBeenCalled();
      });
    });

    describe('deactivate', () => {
      beforeAll(async () => {
        await xhrInterceptor.clear();

        const xhr = new XMLHttpRequest();
        setRequestHeaderMock = jest.spyOn(xhr, 'setRequestHeader');
        xhr.open('GET', allowedUrl);
        xhr.dispatchEvent(new Event('readystatechange'));
      });

      test(`does not add '${SCENARIO_KEY}' header to fetch requests`, async () => {
        expect(setRequestHeaderMock).not.toHaveBeenCalledWith(
          SCENARIO_KEY,
          scenarioKey
        );
      });

      test(`does not add '${SESSION_ID}' header to fetch requests`, async () => {
        expect(setRequestHeaderMock).not.toHaveBeenCalledWith(
          SESSION_ID,
          expect.any(String)
        );
      });
    });
  });

  describe('XMLHttpRequest.prototype.open with matchRules', () => {
    const allowedUrl = `${allowedOrigin}/test`;
    const matchRules = [
      {
        modes: [InterceptMode.develop],
        components: RequestParameter.QueryParam,
      },
    ];

    const originalXMLHttpRequestOpen: typeof XMLHttpRequest.prototype.open =
      XMLHttpRequest.prototype.open;
    let setRequestHeaderMock: SpiedFunction<
      (name: string, value: string) => void
    >;
    let xhrInterceptor: Interceptor;

    beforeAll(async () => {
      xhrInterceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{pattern: allowedUrl, matchRules}],
      });
      xhrInterceptor.withTestTitle(testTitle);
      await xhrInterceptor.apply();
    });

    afterAll(() => {
      XMLHttpRequest.prototype.open = originalXMLHttpRequestOpen;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        const xhr = new XMLHttpRequest();
        setRequestHeaderMock = jest.spyOn(xhr, 'setRequestHeader');
        xhr.open('GET', allowedUrl);
        Object.defineProperty(xhr, 'readyState', {value: 1, writable: true});
        xhr.dispatchEvent(new Event('readystatechange'));
      });

      test(`adds '${MATCH_RULES}' header with base64-encoded JSON to XMLHttpRequest`, () => {
        const matchRulesCall = setRequestHeaderMock.mock.calls.find(
          (c) => c[0] === MATCH_RULES
        );
        expect(matchRulesCall).toBeDefined();
        const encoded = matchRulesCall![1];
        const decoded = JSON.parse(
          Buffer.from(encoded, 'base64').toString('utf-8')
        );
        expect(decoded).toEqual(matchRules);
      });
    });
  });

  describe('XMLHttpRequest.prototype.open with rewriteRules', () => {
    const allowedUrl = `${allowedOrigin}/test`;
    const rewriteRules = [
      {
        parameterRules: [
          {
            type: RequestParameter.Header,
            name: 'foo',
            value: 'bar',
          },
        ],
      },
    ];

    const originalXMLHttpRequestOpen: typeof XMLHttpRequest.prototype.open =
      XMLHttpRequest.prototype.open;
    let setRequestHeaderMock: SpiedFunction<
      (name: string, value: string) => void
    >;
    let xhrInterceptor: Interceptor;

    beforeAll(async () => {
      xhrInterceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{pattern: allowedUrl, rewriteRules}],
      });
      xhrInterceptor.withTestTitle(testTitle);
      await xhrInterceptor.apply();
    });

    afterAll(() => {
      XMLHttpRequest.prototype.open = originalXMLHttpRequestOpen;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        const xhr = new XMLHttpRequest();
        setRequestHeaderMock = jest.spyOn(xhr, 'setRequestHeader');
        xhr.open('GET', allowedUrl);
        Object.defineProperty(xhr, 'readyState', {value: 1, writable: true});
        xhr.dispatchEvent(new Event('readystatechange'));
      });

      test(`adds '${REWRITE_RULES}' header with base64-encoded JSON to XMLHttpRequest`, () => {
        const rewriteRulesCall = setRequestHeaderMock.mock.calls.find(
          (c) => c[0] === REWRITE_RULES
        );
        expect(rewriteRulesCall).toBeDefined();
        const encoded = rewriteRulesCall![1];
        const decoded = JSON.parse(
          Buffer.from(encoded, 'base64').toString('utf-8')
        );
        expect(decoded).toEqual([
          {
            parameter_rules: [
              {type: RequestParameter.Header, name: 'foo', value: 'bar'},
            ],
          },
        ]);
      });
    });
  });

  describe('XMLHttpRequest.prototype.open with scenarioName', () => {
    const allowedUrl = `${allowedOrigin}/test`;

    const originalXMLHttpRequestOpen: typeof XMLHttpRequest.prototype.open =
      XMLHttpRequest.prototype.open;
    let setRequestHeaderMock: SpiedFunction<
      (name: string, value: string) => void
    >;
    let xhrInterceptor: Interceptor;

    beforeAll(async () => {
      xhrInterceptor = new Interceptor({
        scenarioName,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      xhrInterceptor.withTestTitle(testTitle);
      await xhrInterceptor.apply();
    });

    afterAll(() => {
      XMLHttpRequest.prototype.open = originalXMLHttpRequestOpen;
    });

    describe('when strict matching', () => {
      beforeAll(async () => {
        const xhr = new XMLHttpRequest();
        setRequestHeaderMock = jest.spyOn(xhr, 'setRequestHeader');
        xhr.open('GET', allowedUrl);
        // Manually trigger readyState change to OPENED (1)
        Object.defineProperty(xhr, 'readyState', { value: 1, writable: true });
        xhr.dispatchEvent(new Event('readystatechange'));
      });

      test(`adds '${SCENARIO_NAME}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(
          SCENARIO_NAME,
          scenarioName
        );
      });

      test(`adds '${SCENARIO_CREATE_IF_MISSING}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(
          SCENARIO_CREATE_IF_MISSING,
          '1'
        );
      });

      test(`does not add '${SCENARIO_KEY}' header when using scenarioName`, async () => {
        expect(setRequestHeaderMock).not.toHaveBeenCalledWith(
          SCENARIO_KEY,
          expect.anything()
        );
      });

      test(`adds '${SESSION_ID}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(
          SESSION_ID,
          expect.any(String)
        );
      });

      test(`adds '${TEST_TITLE}' header to XMLHttpRequest`, async () => {
        expect(setRequestHeaderMock).toHaveBeenCalledWith(TEST_TITLE, testTitle);
      });
    });
  });

  describe('applyRecord', () => {
    const allowedUrl = `${allowedOrigin}/test`;
    const initialHeaderKey = 'X-Custom-Header';
    const initialHeaderValue = 'custom-value';
    const anotherInitialHeaderKey = 'Authorization';
    const anotherInitialHeaderValue = 'Bearer token123';

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        scenarioName,
        sessionId,
        urls: [{ pattern: allowedUrl }],
        record: {
          order: RecordOrder.Overwrite,
          policy: RecordPolicy.All,
          strategy: RecordStrategy.Full,
        },
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.withInterceptModeRecord().apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('preserves initial headers aside from intercept mode header when applyRecord is called', async () => {
      await fetch(allowedUrl, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
          [anotherInitialHeaderKey]: anotherInitialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [initialHeaderKey]: initialHeaderValue,
          [anotherInitialHeaderKey]: anotherInitialHeaderValue,
          [PROXY_MODE]: InterceptMode.record,
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: expect.any(String),
          [RECORD_POLICY]: RecordPolicy.All,
          [RECORD_STRATEGY]: RecordStrategy.Full,
          [SCENARIO_KEY]: scenarioKey,
          [SCENARIO_NAME]: scenarioName,
          [SCENARIO_CREATE_IF_MISSING]: '1',
          [SESSION_ID]: expect.any(String),
          [TEST_TITLE]: testTitle,
        }),
      });
    });
  });

  describe('record headers filtering', () => {
    const allowedUrl = `${allowedOrigin}/record-headers-filter-test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        mode: InterceptMode.mock,
        scenarioKey,
        scenarioName,
        urls: [{ pattern: allowedUrl }],
        record: {
          order: RecordOrder.Overwrite,
          policy: RecordPolicy.All,
          strategy: RecordStrategy.Full,
        },
      });

      interceptor.withTestTitle(testTitle);
      await interceptor.apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('includes record-specific headers when configured regardless of interceptMode', async () => {
      fetchMock.mockClear();
      await fetch(allowedUrl);

      const call = fetchMock.mock.calls.find(
        (c: unknown) => (c as unknown as [string, RequestInit?])[0] === allowedUrl
      );
      expect(call).toBeDefined();

      const init = (call as unknown as [string, RequestInit?])[1] as {headers?: Record<string, string>};
      const headers = init.headers ?? {};

      expect(headers[PROXY_MODE]).toBe(InterceptMode.mock);
      expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
      expect(headers[OVERWRITE_ID]).toBeDefined();
      expect(headers[RECORD_POLICY]).toBe(RecordPolicy.All);
      expect(headers[RECORD_STRATEGY]).toBe(RecordStrategy.Full);
    });
  });

  describe('mock policy headers', () => {
    const allowedUrl = `${allowedOrigin}/mock-policy-test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('includes MOCK_POLICY header when mode is mock', async () => {
      fetchMock.mockClear();

      const mockInterceptor = new Interceptor({
        mode: InterceptMode.mock,
        urls: [{ pattern: allowedUrl }],
        mock: {
          policy: MockPolicy.All,
        },
      });
      mockInterceptor.withTestTitle(testTitle);
      await mockInterceptor.apply();

      await fetch(allowedUrl);

      const headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.mock);
      expect(headers[MOCK_POLICY]).toBe(MockPolicy.All);
    });

    test('includes MOCK_POLICY header when mock policy is configured regardless of mode', async () => {
      // Mode: record
      fetchMock.mockClear();

      const recordInterceptor = new Interceptor({
        mode: InterceptMode.record,
        urls: [{ pattern: allowedUrl }],
        mock: {
          policy: MockPolicy.All,
        },
      });
      recordInterceptor.withTestTitle(testTitle);
      await recordInterceptor.apply();

      await fetch(allowedUrl);

      let headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.record);
      expect(headers[MOCK_POLICY]).toBe(MockPolicy.All);

      // Mode: unset (default)
      fetchMock.mockClear();

      const defaultInterceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        mock: {
          policy: MockPolicy.All,
        },
      });
      defaultInterceptor.withTestTitle(testTitle);
      await defaultInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBeUndefined();
      expect(headers[MOCK_POLICY]).toBe(MockPolicy.All);
    });

    test('includes path headers when configured regardless of mode', async () => {
      const publicDirectoryPath = '/shared-public';
      const responseFixturesPath = '/shared-fixtures';
      const openApiSpecificationPath = '/shared-openapi.yaml';

      // Mode: mock
      fetchMock.mockClear();

      const mockInterceptor = new Interceptor({
        mode: InterceptMode.mock,
        urls: [{ pattern: allowedUrl }],
        publicDirectoryPath,
        responseFixturesPath,
        openApiSpecificationPath,
      });
      mockInterceptor.withTestTitle(testTitle);
      await mockInterceptor.apply();

      await fetch(allowedUrl);

      let headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.mock);
      expect(headers[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
      expect(headers[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
      expect(headers[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);

      // Mode: record
      fetchMock.mockClear();

      const recordInterceptor = new Interceptor({
        mode: InterceptMode.record,
        urls: [{ pattern: allowedUrl }],
        publicDirectoryPath,
        responseFixturesPath,
        openApiSpecificationPath,
      });
      recordInterceptor.withTestTitle(testTitle);
      await recordInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.record);
      expect(headers[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
      expect(headers[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
      expect(headers[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);

      // Mode: unset (default)
      fetchMock.mockClear();

      const defaultInterceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        publicDirectoryPath,
        responseFixturesPath,
        openApiSpecificationPath,
      });
      defaultInterceptor.withTestTitle(testTitle);
      await defaultInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBeUndefined();
      expect(headers[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
      expect(headers[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
      expect(headers[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);
    });
  });

  describe('test policy headers', () => {
    const allowedUrl = `${allowedOrigin}/test-policy-test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('includes TEST_POLICY header when mode is test', async () => {
      fetchMock.mockClear();

      const testInterceptor = new Interceptor({
        mode: InterceptMode.test,
        urls: [{ pattern: allowedUrl }],
        test: {
          policy: TestPolicy.Found,
        },
      });
      testInterceptor.withTestTitle(testTitle);
      await testInterceptor.apply();

      await fetch(allowedUrl);

      const headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.test);
      expect(headers[TEST_POLICY]).toBe(TestPolicy.Found);
    });

    test('includes TEST_STRATEGY header when test strategy is configured', async () => {
      fetchMock.mockClear();

      const testInterceptor = new Interceptor({
        mode: InterceptMode.test,
        urls: [{ pattern: allowedUrl }],
        test: {
          strategy: TestStrategy.Diff,
        },
      });
      testInterceptor.withTestTitle(testTitle);
      await testInterceptor.apply();

      await fetch(allowedUrl);

      const headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.test);
      expect(headers[TEST_STRATEGY]).toBe(TestStrategy.Diff);
    });

    test('includes TEST_POLICY header when test policy is configured regardless of mode', async () => {
      fetchMock.mockClear();

      const mockInterceptor = new Interceptor({
        mode: InterceptMode.mock,
        urls: [{ pattern: allowedUrl }],
        test: {
          policy: TestPolicy.Found,
        },
      });
      mockInterceptor.withTestTitle(testTitle);
      await mockInterceptor.apply();

      await fetch(allowedUrl);

      let headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.mock);
      expect(headers[TEST_POLICY]).toBe(TestPolicy.Found);

      fetchMock.mockClear();

      const recordInterceptor = new Interceptor({
        mode: InterceptMode.record,
        urls: [{ pattern: allowedUrl }],
        test: {
          policy: TestPolicy.Found,
        },
      });
      recordInterceptor.withTestTitle(testTitle);
      await recordInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.record);
      expect(headers[TEST_POLICY]).toBe(TestPolicy.Found);

      fetchMock.mockClear();

      const defaultInterceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        test: {
          policy: TestPolicy.Found,
        },
      });
      defaultInterceptor.withTestTitle(testTitle);
      await defaultInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBeUndefined();
      expect(headers[TEST_POLICY]).toBe(TestPolicy.Found);
    });

    test('includes path headers when configured regardless of mode', async () => {
      const publicDirectoryPath = '/test-public';
      const responseFixturesPath = '/test-fixtures';
      const openApiSpecificationPath = '/test-openapi.yaml';

      fetchMock.mockClear();

      const testInterceptor = new Interceptor({
        mode: InterceptMode.test,
        urls: [{ pattern: allowedUrl }],
        publicDirectoryPath,
        responseFixturesPath,
        openApiSpecificationPath,
      });
      testInterceptor.withTestTitle(testTitle);
      await testInterceptor.apply();

      await fetch(allowedUrl);

      let headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.test);
      expect(headers[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
      expect(headers[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
      expect(headers[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);

      fetchMock.mockClear();

      const mockInterceptor = new Interceptor({
        mode: InterceptMode.mock,
        urls: [{ pattern: allowedUrl }],
        publicDirectoryPath,
        responseFixturesPath,
        openApiSpecificationPath,
      });
      mockInterceptor.withTestTitle(testTitle);
      await mockInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.mock);
      expect(headers[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
      expect(headers[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
      expect(headers[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);

      fetchMock.mockClear();

      const recordInterceptor = new Interceptor({
        mode: InterceptMode.record,
        urls: [{ pattern: allowedUrl }],
        publicDirectoryPath,
        responseFixturesPath,
        openApiSpecificationPath,
      });
      recordInterceptor.withTestTitle(testTitle);
      await recordInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBe(InterceptMode.record);
      expect(headers[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
      expect(headers[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
      expect(headers[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);

      fetchMock.mockClear();

      const defaultInterceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        publicDirectoryPath,
        responseFixturesPath,
        openApiSpecificationPath,
      });
      defaultInterceptor.withTestTitle(testTitle);
      await defaultInterceptor.apply();

      await fetch(allowedUrl);

      headers = getFetchHeadersForUrl(fetchMock, allowedUrl);

      expect(headers[PROXY_MODE]).toBeUndefined();
      expect(headers[PUBLIC_DIRECTORY_PATH]).toBe(publicDirectoryPath);
      expect(headers[RESPONSE_FIXTURES_PATH]).toBe(responseFixturesPath);
      expect(headers[OPENAPI_SPECIFICATION_PATH]).toBe(openApiSpecificationPath);
    });
  });

  describe('clearRecord', () => {
    const allowedUrl = `${allowedOrigin}/clear-record-test`;
    const recordOrder = RecordOrder.Overwrite;
    const recordPolicy = RecordPolicy.All;
    const recordStrategy = RecordStrategy.Full;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(() => {
      Interceptor.originalFetch = fetchMock;
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('restores constructor mode (mock) after applyRecord() followed by clearRecord()', async () => {
      fetchMock.mockClear();

      interceptor = new Interceptor({
        mode: InterceptMode.mock,
        urls: [{pattern: allowedUrl}],
        record: {
          order: recordOrder,
          policy: recordPolicy,
          strategy: recordStrategy,
        },
      });
      interceptor.withTestTitle(testTitle);

      await interceptor.withInterceptModeRecord().apply();
      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: InterceptMode.record,
        }),
      });

      fetchMock.mockClear();
      interceptor.withInterceptMode().apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: InterceptMode.mock,
        }),
      });
    });
  });

  describe('applyRecord with RecordOrder.Overwrite per URL behavior', () => {
    const allowedUrl = `${allowedOrigin}/test-per-url`;
    const initialHeaderKey = 'X-Custom-Header';
    const initialHeaderValue = 'custom-value';

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        scenarioName,
        sessionId,
        urls: [{ pattern: allowedUrl }],
        record: {
          order: RecordOrder.Overwrite,
          policy: RecordPolicy.All,
          strategy: RecordStrategy.Full,
        },
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.withInterceptModeRecord().apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('sends overwrite header only once per URL', async () => {
      fetchMock.mockClear();

      // First request to allowedUrl should include RECORD_ORDER
      await fetch(allowedUrl, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: expect.any(String),
        }),
      });

      fetchMock.mockClear();

      // Second request to same URL should NOT include RECORD_ORDER or OVERWRITE_ID
      await fetch(allowedUrl, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [RECORD_ORDER]: expect.anything(),
        }),
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [OVERWRITE_ID]: expect.anything(),
        }),
      });
    });

    test('drops overwrite headers passed by the app after the first request', async () => {
      await fetch(allowedUrl);
      fetchMock.mockClear();

      await fetch(allowedUrl, {
        headers: {
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: 'stale-id',
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [RECORD_ORDER]: expect.anything(),
        }),
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [OVERWRITE_ID]: expect.anything(),
        }),
      });
    });
  });

  describe('applyRecord with RecordOrder.Overwrite per URL pattern (RegExp)', () => {
    const urlPattern = new RegExp(`${allowedOrigin}/api/.*`);
    const url1 = `${allowedOrigin}/api/users`;
    const url2 = `${allowedOrigin}/api/posts`;
    const initialHeaderKey = 'X-Custom-Header';
    const initialHeaderValue = 'custom-value';

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        scenarioName,
        sessionId,
        urls: [{ pattern: urlPattern }],
        record: {
          order: RecordOrder.Overwrite,
          policy: RecordPolicy.All,
          strategy: RecordStrategy.Full,
        },
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.withInterceptModeRecord().apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('sends overwrite header only once per URL pattern, not per actual URL', async () => {
      fetchMock.mockClear();

      // First request to url1 should include RECORD_ORDER
      await fetch(url1, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenLastCalledWith(url1, {
        headers: expect.objectContaining({
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: expect.any(String),
        }),
      });

      fetchMock.mockClear();

      // Request to url2 (different URL, same pattern) should NOT include RECORD_ORDER or OVERWRITE_ID
      await fetch(url2, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenLastCalledWith(url2, {
        headers: expect.not.objectContaining({
          [RECORD_ORDER]: expect.anything(),
        }),
      });

      expect(fetchMock).toHaveBeenLastCalledWith(url2, {
        headers: expect.not.objectContaining({
          [OVERWRITE_ID]: expect.anything(),
        }),
      });
    });
  });

  describe('with RecordOrder.Overwrite and multiple URLs', () => {
    const allowedUrl1 = `${allowedOrigin}/test1`;
    const allowedUrl2 = `${allowedOrigin}/test2`;
    const initialHeaderKey = 'X-Custom-Header';
    const initialHeaderValue = 'custom-value';

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        scenarioName,
        sessionId,
        urls: [{ pattern: allowedUrl1 }, { pattern: allowedUrl2 }],
        record: {
          order: RecordOrder.Overwrite,
          policy: RecordPolicy.All,
          strategy: RecordStrategy.Full,
        },
      });
      interceptor.withTestTitle(testTitle);
      await interceptor.withInterceptModeRecord().apply();
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('sends overwrite header once per unique URL', async () => {
      fetchMock.mockClear();

      // First request to allowedUrl1 should include RECORD_ORDER
      await fetch(allowedUrl1, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenLastCalledWith(allowedUrl1, {
        headers: expect.objectContaining({
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: expect.any(String),
        }),
      });

      fetchMock.mockClear();

      // First request to allowedUrl2 should also include RECORD_ORDER
      await fetch(allowedUrl2, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenLastCalledWith(allowedUrl2, {
        headers: expect.objectContaining({
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: expect.any(String),
        }),
      });

      fetchMock.mockClear();

      // Second request to allowedUrl1 should NOT include RECORD_ORDER
      await fetch(allowedUrl1, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenLastCalledWith(allowedUrl1, {
        headers: expect.not.objectContaining({
          [RECORD_ORDER]: expect.anything(),
        }),
      });

      fetchMock.mockClear();

      // Second request to allowedUrl2 should NOT include RECORD_ORDER
      await fetch(allowedUrl2, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenLastCalledWith(allowedUrl2, {
        headers: expect.not.objectContaining({
          [RECORD_ORDER]: expect.anything(),
        }),
      });
    });
  });

  describe('applyRecord with RecordOrder.Overwrite - multiple apply() calls', () => {
    const allowedUrl = `${allowedOrigin}/test-reapply`;
    const initialHeaderKey = 'X-Custom-Header';
    const initialHeaderValue = 'custom-value';

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(async () => {
      Interceptor.originalFetch = fetchMock;

      interceptor = new Interceptor({
        scenarioKey,
        scenarioName,
        sessionId,
        urls: [{ pattern: allowedUrl }],
        record: {
          order: RecordOrder.Overwrite,
          policy: RecordPolicy.All,
          strategy: RecordStrategy.Full,
        },
      });
      interceptor.withTestTitle(testTitle);
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test('resets URL tracking when apply() is called again', async () => {
      // First apply()
      await interceptor.withInterceptModeRecord().apply();
      fetchMock.mockClear();

      // First request should include RECORD_ORDER
      await fetch(allowedUrl, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: expect.any(String),
        }),
      });

      fetchMock.mockClear();

      // Second request should NOT include RECORD_ORDER or OVERWRITE_ID
      await fetch(allowedUrl, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [RECORD_ORDER]: expect.anything(),
        }),
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [OVERWRITE_ID]: expect.anything(),
        }),
      });

      // Call apply() again - this should reset urlsToVisit
      await interceptor.withInterceptModeRecord().apply();
      fetchMock.mockClear();

      // First request after reapply should include RECORD_ORDER again
      await fetch(allowedUrl, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: expect.any(String),
        }),
      });

      fetchMock.mockClear();

      // Second request after reapply should NOT include RECORD_ORDER or OVERWRITE_ID
      await fetch(allowedUrl, {
        headers: {
          [initialHeaderKey]: initialHeaderValue,
        },
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [RECORD_ORDER]: expect.anything(),
        }),
      });

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.not.objectContaining({
          [OVERWRITE_ID]: expect.anything(),
        }),
      });
    });

    describe('with RecordOrder.Append', () => {
      const allowedUrl = `${allowedOrigin}/test`;
      const initialHeaderKey = 'X-Custom-Header';
      const initialHeaderValue = 'custom-value';

      const fetchMock = jest.fn(async (): Promise<Response> => {
        return Promise.resolve(new Response(null, {status: 200}));
      });
      const originalFetch: typeof window.fetch = window.fetch;

      beforeAll(async () => {
        Interceptor.originalFetch = fetchMock;

        interceptor = new Interceptor({
          scenarioKey,
          scenarioName,
          sessionId,
          urls: [{ pattern: allowedUrl }],
          record: {
            order: RecordOrder.Append,
            policy: RecordPolicy.All,
            strategy: RecordStrategy.Full,
          },
        });
        interceptor.withTestTitle(testTitle);
        await interceptor.withInterceptModeRecord().apply();
      });

      afterAll(() => {
        Interceptor.originalFetch = originalFetch;
      });

      test('does not include OVERWRITE_ID header when RecordOrder is not Overwrite', async () => {
        fetchMock.mockClear();

        await fetch(allowedUrl, {
          headers: {
            [initialHeaderKey]: initialHeaderValue,
          },
        });

        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.objectContaining({
            [initialHeaderKey]: initialHeaderValue,
            [PROXY_MODE]: InterceptMode.record,
            [RECORD_ORDER]: RecordOrder.Append,
            [RECORD_POLICY]: RecordPolicy.All,
            [RECORD_STRATEGY]: RecordStrategy.Full,
            [SCENARIO_KEY]: scenarioKey,
            [SCENARIO_NAME]: scenarioName,
            [SCENARIO_CREATE_IF_MISSING]: '1',
            [SESSION_ID]: expect.any(String),
            [TEST_TITLE]: testTitle,
          }),
        });

        expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
          headers: expect.not.objectContaining({
            [OVERWRITE_ID]: expect.anything(),
          }),
        });
      });
    });
  });

  describe('filterOverwriteHeader', () => {
    let testInterceptor: Interceptor;
    let headers: Record<string, string>;
    let urlsToVisit: (RegExp | string)[];

    beforeAll(() => {
      testInterceptor = new Interceptor({
        urls: [],
      });
    });

    beforeEach(() => {
      headers = {
        [RECORD_ORDER]: RecordOrder.Overwrite,
        [OVERWRITE_ID]: 'test-id',
      };
    });

    describe('with string patterns', () => {
      beforeEach(() => {
        urlsToVisit = ['https://example.com/exact', 'https://example.com/other'];
      });

      test('removes pattern on exact string match', () => {
        const url = 'https://example.com/exact';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toEqual(['https://example.com/other']);
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
        expect(headers[OVERWRITE_ID]).toBe('test-id');
      });

      test('removes overwrite headers when no match found', () => {
        const url = 'https://example.com/notfound';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toEqual(['https://example.com/exact', 'https://example.com/other']);
        expect(headers[RECORD_ORDER]).toBeUndefined();
        expect(headers[OVERWRITE_ID]).toBeUndefined();
      });
    });

    describe('with RegExp patterns', () => {
      beforeEach(() => {
        urlsToVisit = [/\/api\/.*/, /\/admin\/.*/];
      });

      test('removes pattern when actual URL matches RegExp', () => {
        const url = 'https://example.com/api/users';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toHaveLength(1);
        expect(urlsToVisit[0]).toEqual(/\/admin\/.*/);
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
        expect(headers[OVERWRITE_ID]).toBe('test-id');
      });

      test('removes pattern when RegExp pattern matches another RegExp pattern', () => {
        const url = /\/api\/.*/;
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toHaveLength(1);
        expect(urlsToVisit[0]).toEqual(/\/admin\/.*/);
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
        expect(headers[OVERWRITE_ID]).toBe('test-id');
      });

      test('removes overwrite headers when URL does not match any pattern', () => {
        const url = 'https://example.com/other/path';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toHaveLength(2);
        expect(headers[RECORD_ORDER]).toBeUndefined();
        expect(headers[OVERWRITE_ID]).toBeUndefined();
      });
    });

    describe('with RegExp global flag', () => {
      test('handles RegExp with global flag correctly', () => {
        const pattern = /\/api\/.*/g;
        urlsToVisit = [pattern];

        // First test
        const url1 = 'https://example.com/api/users';
        (testInterceptor as any).filterOverwriteHeader(headers, url1, urlsToVisit);

        expect(urlsToVisit).toHaveLength(0);
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);

        // Verify lastIndex was reset (pattern should have lastIndex = 0)
        expect(pattern.lastIndex).toBe(0);
      });

      test('handles failed match with global flag correctly', () => {
        const pattern = /\/api\/.*/g;
        urlsToVisit = [pattern];

        // Test URL that doesn't match
        const url = 'https://example.com/other/path';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toHaveLength(1);
        expect(headers[RECORD_ORDER]).toBeUndefined();
        expect(headers[OVERWRITE_ID]).toBeUndefined();

        // Verify lastIndex was reset
        expect(pattern.lastIndex).toBe(0);
      });

      test('handles multiple tests with global flag correctly', () => {
        const pattern = /\/api\/.*/g;
        urlsToVisit = [pattern, /\/admin\/.*/];

        // First, test a non-matching URL
        headers = {
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: 'test-id',
        };
        const url1 = 'https://example.com/other/path';
        (testInterceptor as any).filterOverwriteHeader(headers, url1, urlsToVisit);

        expect(pattern.lastIndex).toBe(0);
        expect(urlsToVisit).toHaveLength(2);

        // Then test a matching URL - should work despite previous test
        headers = {
          [RECORD_ORDER]: RecordOrder.Overwrite,
          [OVERWRITE_ID]: 'test-id',
        };
        const url2 = 'https://example.com/api/users';
        (testInterceptor as any).filterOverwriteHeader(headers, url2, urlsToVisit);

        expect(urlsToVisit).toHaveLength(1);
        expect(urlsToVisit[0]).toEqual(/\/admin\/.*/);
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
      });
    });

    describe('with RegExp sticky flag', () => {
      test('handles RegExp with sticky flag correctly', () => {
        const pattern = /\/api\/.*/y;
        urlsToVisit = [pattern];

        const url = 'https://example.com/api/users';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        // Verify lastIndex was reset
        expect(pattern.lastIndex).toBe(0);
      });
    });

    describe('with mixed patterns', () => {
      beforeEach(() => {
        urlsToVisit = [
          'https://example.com/exact',
          /\/api\/.*/,
          'https://example.com/other',
        ];
      });

      test('removes first matching pattern only', () => {
        const url = 'https://example.com/exact';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toHaveLength(2);
        expect(urlsToVisit[0]).toEqual(/\/api\/.*/);
        expect(urlsToVisit[1]).toBe('https://example.com/other');
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
      });

      test('matches RegExp pattern when string pattern does not match', () => {
        const url = 'https://example.com/api/users';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toHaveLength(2);
        expect(urlsToVisit[0]).toBe('https://example.com/exact');
        expect(urlsToVisit[1]).toBe('https://example.com/other');
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
      });
    });

    describe('when RECORD_ORDER is not Overwrite', () => {
      test('does not modify headers or urlsToVisit', () => {
        headers = {
          [RECORD_ORDER]: RecordOrder.Append,
          [OVERWRITE_ID]: 'test-id',
        };
        urlsToVisit = ['https://example.com/exact'];

        const url = 'https://example.com/exact';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toEqual(['https://example.com/exact']);
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Append);
        expect(headers[OVERWRITE_ID]).toBe('test-id');
      });
    });

    describe('edge cases', () => {
      test('handles empty urlsToVisit array', () => {
        urlsToVisit = [];
        const url = 'https://example.com/any';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toEqual([]);
        expect(headers[RECORD_ORDER]).toBeUndefined();
        expect(headers[OVERWRITE_ID]).toBeUndefined();
      });

      test('handles complex RegExp patterns', () => {
        urlsToVisit = [/^https:\/\/api\.example\.com\/v[0-9]+\/users$/];
        const url = 'https://api.example.com/v2/users';
        (testInterceptor as any).filterOverwriteHeader(headers, url, urlsToVisit);

        expect(urlsToVisit).toHaveLength(0);
        expect(headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
      });
    });
  });

  describe('fluent API methods preserve values when apply() is called', () => {
    const allowedUrl = `${allowedOrigin}/test`;
    const fluentScenarioKey = 'fluent-api-key';
    const fluentScenarioName = 'fluent-api-name';
    const fluentRecordOrder = RecordOrder.Overwrite;
    const fluentRecordPolicy = RecordPolicy.All;
    const fluentRecordStrategy = RecordStrategy.Full;
    const fluentMode = InterceptMode.develop;
    const fluentMockPolicy = MockPolicy.All;
    const fluentTestPolicy = TestPolicy.Found;
    const fluentTestStrategy = TestStrategy.Fuzzy;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    test('preserves scenarioKey set via withScenarioKey() when apply() is called without scenarioKey in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: scenarioKey is NOT set in constructor options
      });
      
      // Set scenarioKey via fluent API
      interceptor.withScenarioKey(fluentScenarioKey);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SCENARIO_KEY]: fluentScenarioKey,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves scenarioName set via withScenarioName() when apply() is called without scenarioName in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: scenarioName is NOT set in constructor options
      });
      
      // Set scenarioName via fluent API
      interceptor.withScenarioName(fluentScenarioName);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SCENARIO_NAME]: fluentScenarioName,
          [SCENARIO_CREATE_IF_MISSING]: '1',
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves record order set via withRecordOrder() when apply() is called without record.order in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: record.order is NOT set in constructor options
      });
      
      // Set record order via fluent API
      interceptor.withRecordOrder(fluentRecordOrder);
      interceptor.withInterceptMode(InterceptMode.record);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [RECORD_ORDER]: fluentRecordOrder,
          [OVERWRITE_ID]: expect.any(String),
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves record policy set via withRecordPolicy() when apply() is called without record.policy in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: record.policy is NOT set in constructor options
      });
      
      // Set record policy via fluent API
      interceptor.withRecordPolicy(fluentRecordPolicy);
      interceptor.withInterceptMode(InterceptMode.record);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [RECORD_POLICY]: fluentRecordPolicy,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves record strategy set via withRecordStrategy() when apply() is called without record.strategy in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: record.strategy is NOT set in constructor options
      });
      
      // Set record strategy via fluent API
      interceptor.withRecordStrategy(fluentRecordStrategy);
      interceptor.withInterceptMode(InterceptMode.record);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [RECORD_STRATEGY]: fluentRecordStrategy,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves mock policy set via withMockPolicy() when apply() is called without mock.policy in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: mock.policy is NOT set in constructor options
      });
      
      // Set mock policy via fluent API
      interceptor.withMockPolicy(fluentMockPolicy);
      interceptor.withInterceptMode(InterceptMode.mock);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [MOCK_POLICY]: fluentMockPolicy,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves test policy set via withTestPolicy() when apply() is called without test.policy in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
      });

      interceptor.withTestPolicy(fluentTestPolicy);
      interceptor.withInterceptMode(InterceptMode.test);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [TEST_POLICY]: fluentTestPolicy,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves test strategy set via withTestStrategy() when apply() is called without test.strategy in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
      });

      interceptor.withTestStrategy(fluentTestStrategy);
      interceptor.withInterceptMode(InterceptMode.test);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [TEST_STRATEGY]: fluentTestStrategy,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('allows explicit override when test.policy is provided in apply() options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const overrideTestPolicy = TestPolicy.None;
      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
      });

      interceptor.withTestPolicy(fluentTestPolicy);
      interceptor.withInterceptMode(InterceptMode.test);
      await interceptor.apply({ test: { policy: overrideTestPolicy } });

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [TEST_POLICY]: overrideTestPolicy,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [TEST_POLICY]: fluentTestPolicy,
          }),
        })
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('prefers fluent test policy over constructor test policy when apply() is called without test.policy in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const ctorTestPolicy = TestPolicy.None;

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        test: { policy: ctorTestPolicy },
      });

      interceptor.withTestPolicy(fluentTestPolicy);
      interceptor.withInterceptMode(InterceptMode.test);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [TEST_POLICY]: fluentTestPolicy,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [TEST_POLICY]: ctorTestPolicy,
          }),
        })
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('allows explicit override when scenarioKey is provided in apply() options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const overrideScenarioKey = 'override-key';
      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
      });
      
      // Set scenarioKey via fluent API
      interceptor.withScenarioKey(fluentScenarioKey);
      // Override via apply() options
      await interceptor.apply({ scenarioKey: overrideScenarioKey });

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SCENARIO_KEY]: overrideScenarioKey,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [SCENARIO_KEY]: fluentScenarioKey,
          }),
        })
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('prefers fluent scenarioKey over constructor scenarioKey when apply() is called without scenarioKey in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const ctorScenarioKey = 'ctor-scenario-key';

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        scenarioKey: ctorScenarioKey,
      });

      // Override constructor scenarioKey via fluent API
      interceptor.withScenarioKey(fluentScenarioKey);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SCENARIO_KEY]: fluentScenarioKey,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [SCENARIO_KEY]: ctorScenarioKey,
          }),
        }),
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves scenarioKey when apply() is called with only urls option', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
      });
      
      // Set scenarioKey via fluent API
      interceptor.withScenarioKey(fluentScenarioKey);
      // Call apply() with only urls, no scenarioKey
      await interceptor.apply({ urls: [{ pattern: `${allowedOrigin}/other` }] });

      await fetch(`${allowedOrigin}/other`);

      expect(fetchMock).toHaveBeenCalledWith(`${allowedOrigin}/other`, {
        headers: expect.objectContaining({
          [SCENARIO_KEY]: fluentScenarioKey,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves sessionId set via withSessionId() when apply() is called without sessionId in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const fluentSessionId = 'fluent-session';

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: sessionId is NOT set in constructor options
      });

      // Set sessionId via fluent API
      interceptor.withSessionId(fluentSessionId);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SESSION_ID]: fluentSessionId,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('allows explicit override when sessionId is provided in apply() options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const fluentSessionId = 'fluent-session';
      const overrideSessionId = 'override-session';

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
      });

      interceptor.withSessionId(fluentSessionId);
      await interceptor.apply({ sessionId: overrideSessionId });

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SESSION_ID]: overrideSessionId,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [SESSION_ID]: fluentSessionId,
          }),
        }),
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('prefers fluent sessionId over constructor sessionId when apply() is called without sessionId in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const ctorSessionId = 'ctor-session';
      const fluentSessionId = 'fluent-session';

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        sessionId: ctorSessionId,
      });

      // Override constructor sessionId via fluent API
      interceptor.withSessionId(fluentSessionId);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SESSION_ID]: fluentSessionId,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [SESSION_ID]: ctorSessionId,
          }),
        }),
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('uses constructor sessionId when no fluent or apply() sessionId is provided', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const ctorSessionId = 'ctor-session-only';

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        sessionId: ctorSessionId,
      });

      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [SESSION_ID]: ctorSessionId,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('preserves mode set via withInterceptMode() when apply() is called without mode in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        // Note: mode is NOT set in constructor options
      });
      
      // Set mode via fluent API
      interceptor.withInterceptMode(fluentMode);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: fluentMode,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('allows explicit override when mode is provided in apply() options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const overrideMode = InterceptMode.mock;
      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
      });
      
      interceptor.withInterceptMode(fluentMode);
      await interceptor.apply({ mode: overrideMode });

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: overrideMode,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [PROXY_MODE]: fluentMode,
          }),
        }),
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('prefers fluent mode over constructor mode when apply() is called without mode in options', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const ctorMode = InterceptMode.mock;

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        mode: ctorMode,
      });

      // Override constructor mode via fluent API
      interceptor.withInterceptMode(fluentMode);
      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: fluentMode,
        }),
      });

      expect(fetchMock).not.toHaveBeenCalledWith(
        allowedUrl,
        expect.objectContaining({
          headers: expect.objectContaining({
            [PROXY_MODE]: ctorMode,
          }),
        }),
      );

      Interceptor.originalFetch = originalFetch;
    });

    test('uses constructor mode when no fluent or apply() mode is provided', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const ctorMode = InterceptMode.test;

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        mode: ctorMode,
      });

      await interceptor.apply();

      await fetch(allowedUrl);

      expect(fetchMock).toHaveBeenCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: ctorMode,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });

    test('applies updated mode from withInterceptMode() after apply() without reapplying', async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      const initialMode = InterceptMode.mock;
      const updatedMode = InterceptMode.record;

      interceptor = new Interceptor({
        urls: [{ pattern: allowedUrl }],
        mode: initialMode,
      });

      // Initial apply() installs the interceptor with the constructor mode
      await interceptor.apply();

      // First request should use the initial mode from constructor options
      await fetch(allowedUrl);
      expect(fetchMock).toHaveBeenLastCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: initialMode,
        }),
      });

      fetchMock.mockClear();

      // Update mode via fluent API *after* apply(), without re-calling apply()
      interceptor.withInterceptMode(updatedMode);

      // Subsequent requests should see the updated mode header
      await fetch(allowedUrl);
      expect(fetchMock).toHaveBeenLastCalledWith(allowedUrl, {
        headers: expect.objectContaining({
          [PROXY_MODE]: updatedMode,
        }),
      });

      Interceptor.originalFetch = originalFetch;
    });
  });

  describe('INTERCEPT_ACTIVE header', () => {
    const allowedUrl = `${allowedOrigin}/intercept-active-test`;

    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;

    beforeAll(() => {
      Interceptor.originalFetch = fetchMock;
    });

    afterAll(() => {
      Interceptor.originalFetch = originalFetch;
    });

    test(`adds '${INTERCEPT_ACTIVE}' header when apply() is called`, async () => {
      fetchMock.mockClear();

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      await interceptor.apply();
      await fetch(allowedUrl);

      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[INTERCEPT_ACTIVE]).toBe('1');
    });

    test(`adds '${INTERCEPT_ACTIVE}' header when enable() is called`, async () => {
      fetchMock.mockClear();

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      await interceptor.enable();
      await fetch(allowedUrl);

      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[INTERCEPT_ACTIVE]).toBe('1');
    });

    test(`removes '${INTERCEPT_ACTIVE}' header after clear()`, async () => {
      fetchMock.mockClear();

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      await interceptor.apply();
      interceptor.clear();
      await fetch(allowedUrl);

      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[INTERCEPT_ACTIVE]).toBeUndefined();
    });

    test(`removes '${INTERCEPT_ACTIVE}' header after disable()`, async () => {
      fetchMock.mockClear();

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      await interceptor.enable();
      await interceptor.disable();
      await fetch(allowedUrl);

      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[INTERCEPT_ACTIVE]).toBeUndefined();
    });

    test(`preserves '${INTERCEPT_ACTIVE}' header after withDefaultSettings()`, async () => {
      fetchMock.mockClear();

      interceptor = new Interceptor({
        scenarioKey,
        sessionId,
        urls: [{ pattern: allowedUrl }],
      });
      await interceptor.apply();
      interceptor.withScenarioName('test').withDefaultSettings();
      await fetch(allowedUrl);

      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[INTERCEPT_ACTIVE]).toBe('1');
    });
  });

  describe('request sequence id', () => {
    const fetchMock = jest.fn(async (): Promise<Response> => {
      return Promise.resolve(new Response(null, {status: 200}));
    });
    const originalFetch: typeof window.fetch = window.fetch;
    const allowedUrl = `${allowedOrigin}/api/users`;

    beforeEach(async () => {
      Interceptor.originalFetch = fetchMock;
      fetchMock.mockClear();

      interceptor = new Interceptor({
        sessionId,
        urls: [
          { pattern: new RegExp(`${allowedOrigin}/.*`) },
        ],
      });
      await interceptor.apply();
    });

    afterEach(() => {
      interceptor.clear();
      Interceptor.originalFetch = originalFetch;
    });

    test(`adds '${REQUEST_SEQUENCE_ID}' starting at 0`, async () => {
      await fetch(allowedUrl);

      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[REQUEST_SEQUENCE_ID]).toBe('0');
    });

    test('resets counters when a new session is created after clear()', async () => {
      await fetch(allowedUrl);
      await fetch(allowedUrl);

      const beforeClear = fetchMock.mock.calls.map(
        (c: unknown) =>
          ((c as unknown as [string, RequestInit?])[1]?.headers as Record<string, string>)?.[
            REQUEST_SEQUENCE_ID
          ]
      );
      expect(beforeClear).toEqual(['0', '1']);

      interceptor.clear();
      fetchMock.mockClear();
      await interceptor.apply({ sessionId: 'new-session' });

      await fetch(allowedUrl);
      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[REQUEST_SEQUENCE_ID]).toBe('0');
    });

    test('does not reset counters when apply() is called without clearing the session', async () => {
      await fetch(allowedUrl);
      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[REQUEST_SEQUENCE_ID]).toBe('0');

      fetchMock.mockClear();
      await interceptor.apply();
      await fetch(allowedUrl);

      expect(getFetchHeadersForUrl(fetchMock, allowedUrl)[REQUEST_SEQUENCE_ID]).toBe('1');
    });
  });
});
