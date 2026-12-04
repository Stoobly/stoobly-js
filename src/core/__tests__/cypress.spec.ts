import {jest} from '@jest/globals';

import {
  INTERCEPT_ACTIVE,
  OVERWRITE_ID,
  PROXY_MODE,
  RECORD_ORDER,
  REQUEST_SEQUENCE_ID,
  REWRITE_RULES,
  SCENARIO_CREATE_IF_MISSING,
  SCENARIO_KEY,
  SCENARIO_NAME,
  SESSION_ID,
  TEST_TITLE,
} from '@constants/custom_headers';
import {
  InterceptMode,
  RecordOrder,
  RequestParameter,
} from '@constants/intercept';
import {Cypress} from '@core/cypress';

import {CYPRESS_FRAMEWORK, getTestFramework} from '../../utils/test-detection';

type CyHandler = (req: any) => void;

interface CyRequest {
  continue: jest.Mock<() => void>;
  headers: Record<string, string>;
  method: string;
  url: string;
}

describe('Cypress', () => {
  const url = 'https://docs.stoobly.com/api';
  const pattern = /docs\.stoobly\.com\/api/;

  let intercept: jest.Mock<
    (pattern: string | RegExp, handler: CyHandler) => void
  >;

  function lastHandlerFor(p: string | RegExp): CyHandler {
    const calls = intercept.mock.calls.filter((c) => c[0] === p);
    if (!calls.length) {
      throw new Error(`No intercept registered for ${p}`);
    }
    return calls[calls.length - 1][1];
  }

  function dispatch(
    p: string | RegExp,
    request: Partial<CyRequest> = {}
  ): CyRequest {
    const req: CyRequest = {
      continue: jest.fn(),
      headers: {},
      method: 'GET',
      url,
      ...request,
    };
    lastHandlerFor(p)(req);
    return req;
  }

  beforeEach(() => {
    intercept = jest.fn();
    (window as any).cy = {intercept};
  });

  afterEach(() => {
    delete (window as any).cy;
    delete (window as any).Cypress;
  });

  test('sets the test framework to cypress on construction', () => {
    expect(new Cypress({urls: []})).toBeInstanceOf(Cypress);
    expect(getTestFramework()).toBe(CYPRESS_FRAMEWORK);
  });

  describe('enable()', () => {
    test('registers cy.intercept for each url pattern', () => {
      new Cypress({urls: [url, pattern]}).enable();

      expect(intercept).toHaveBeenCalledTimes(2);
      expect(intercept.mock.calls.map((c) => c[0])).toEqual([url, pattern]);
    });

    test('returns the session id', () => {
      const sessionId = new Cypress({
        urls: [url],
        sessionId: 'session-1',
      }).enable();
      expect(sessionId).toBe('session-1');
    });

    test('auto-generates a session id when none is provided', () => {
      const sessionId = new Cypress({urls: [url]}).enable();
      expect(sessionId).toMatch(/^\d+$/);
    });

    test('injects stoobly headers, preserves request headers and continues the request', () => {
      new Cypress({
        urls: [url],
        scenarioKey: 'key-1',
        sessionId: 'session-1',
        mode: InterceptMode.record,
      }).enable();

      const req = dispatch(url, {headers: {accept: 'application/json'}});

      expect(req.continue).toHaveBeenCalledTimes(1);
      expect(req.headers).toEqual(
        expect.objectContaining({
          accept: 'application/json',
          [INTERCEPT_ACTIVE]: '1',
          [PROXY_MODE]: InterceptMode.record,
          [SCENARIO_KEY]: 'key-1',
          [SESSION_ID]: 'session-1',
          [REQUEST_SEQUENCE_ID]: expect.any(String),
        })
      );
    });

    test('handles RegExp url patterns', () => {
      new Cypress({urls: [pattern], scenarioKey: 'key-1'}).enable();

      const req = dispatch(pattern, {url: `${url}/users`, method: 'POST'});
      expect(req.headers[SCENARIO_KEY]).toBe('key-1');
    });

    test('adds scenario create-if-missing header when scenario name is set', () => {
      new Cypress({urls: [url]}).enable({scenarioName: 'my scenario'});

      const req = dispatch(url);
      expect(req.headers[SCENARIO_NAME]).toBe('my scenario');
      expect(req.headers[SCENARIO_CREATE_IF_MISSING]).toBe('1');
    });

    test('applies url-specific rewrite rules', () => {
      new Cypress({
        urls: [
          {
            pattern: url,
            rewriteRules: [
              {
                parameterRules: [
                  {
                    type: RequestParameter.Header,
                    name: 'Authorization',
                    value: 'x',
                  },
                ],
              },
            ],
          },
        ],
      }).enable();

      const req = dispatch(url);
      const decoded = JSON.parse(
        Buffer.from(req.headers[REWRITE_RULES], 'base64').toString('utf-8')
      );
      expect(decoded).toEqual([
        {
          parameter_rules: [
            {type: RequestParameter.Header, name: 'Authorization', value: 'x'},
          ],
        },
      ]);
    });

    test('sends overwrite headers only on the first request per pattern', () => {
      new Cypress({
        urls: [url],
        record: {order: RecordOrder.Overwrite},
      }).enable();

      const first = dispatch(url);
      const second = dispatch(url);

      expect(first.headers[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
      expect(first.headers[OVERWRITE_ID]).toBeDefined();
      expect(second.headers[RECORD_ORDER]).toBeUndefined();
      expect(second.headers[OVERWRITE_ID]).toBeUndefined();
    });

    test('re-enabling registers pass-through intercepts for old urls, then new intercepts', () => {
      const interceptor = new Cypress({urls: [url]});
      interceptor.enable();
      interceptor.enable({urls: [pattern]});

      // 1: original, 2: pass-through for old url, 3: new pattern
      expect(intercept.mock.calls.map((c) => c[0])).toEqual([
        url,
        url,
        pattern,
      ]);

      const passthrough = intercept.mock.calls[1][1];
      const req = {continue: jest.fn(), headers: {} as Record<string, string>};
      passthrough(req);
      expect(req.continue).toHaveBeenCalled();
      expect(req.headers).toEqual({});
    });

    test('does nothing when cy is not available', () => {
      delete (window as any).cy;
      expect(() => new Cypress({urls: [url]}).enable()).not.toThrow();
    });
  });

  describe('disable()', () => {
    test('replaces intercepts with pass-through handlers', () => {
      const interceptor = new Cypress({urls: [url, pattern]});
      interceptor.enable();
      intercept.mockClear();

      interceptor.disable();

      expect(intercept).toHaveBeenCalledTimes(2);
      const req = {continue: jest.fn(), headers: {} as Record<string, string>};
      intercept.mock.calls[0][1](req);
      expect(req.continue).toHaveBeenCalled();
      expect(req.headers[SCENARIO_KEY]).toBeUndefined();
    });

    test('does nothing when never enabled', () => {
      new Cypress({urls: [url]}).disable();
      expect(intercept).not.toHaveBeenCalled();
    });

    test('resets the session so the next enable() picks a new id', () => {
      const interceptor = new Cypress({urls: [url]});
      interceptor.enable({sessionId: 'first'});
      interceptor.disable();

      expect(interceptor.enable({sessionId: 'second'})).toBe('second');
    });
  });

  describe('withScenarioNameFromTest()', () => {
    function scenarioNameFor(cypressGlobal: any) {
      (window as any).Cypress = cypressGlobal;
      new Cypress({urls: [url]}).withScenarioNameFromTest().enable();
      return dispatch(url).headers[SCENARIO_NAME];
    }

    test('uses spec name and current test title', () => {
      expect(
        scenarioNameFor({
          spec: {name: 'login.cy.js', relative: 'e2e/login.cy.js'},
          currentTest: {title: 'logs in'},
        })
      ).toBe('login.cy.js -- logs in');
    });

    test('falls back to the basename of spec.relative', () => {
      expect(
        scenarioNameFor({
          spec: {relative: 'e2e/nested/login.cy.js'},
          currentTest: {title: 'logs in'},
        })
      ).toBe('login.cy.js -- logs in');
    });

    test('falls back to the basename of spec.absolute', () => {
      expect(
        scenarioNameFor({
          spec: {absolute: '/repo/e2e/login.cy.js'},
          currentTest: {title: 'logs in'},
        })
      ).toBe('login.cy.js -- logs in');
    });

    test('uses only the spec when there is no current test', () => {
      expect(scenarioNameFor({spec: {name: 'login.cy.js'}})).toBe(
        'login.cy.js'
      );
    });

    test('omits the scenario name when Cypress is not available', () => {
      expect(scenarioNameFor(undefined)).toBeUndefined();
    });
  });

  test('detects the test title from Cypress.currentTest', () => {
    (window as any).Cypress = {currentTest: {title: 'auto title'}};
    new Cypress({urls: [url]}).enable();

    expect(dispatch(url).headers[TEST_TITLE]).toBe('auto title');
  });
});
