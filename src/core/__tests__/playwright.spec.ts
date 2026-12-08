import {jest} from '@jest/globals';

import {
  INTERCEPT_ACTIVE,
  MATCH_RULES,
  MOCK_POLICY,
  OVERWRITE_ID,
  PROXY_MODE,
  RECORD_ORDER,
  REQUEST_SEQUENCE_ID,
  SCENARIO_CREATE_IF_MISSING,
  SCENARIO_KEY,
  SCENARIO_NAME,
  SESSION_ID,
} from '@constants/custom_headers';
import {
  InterceptMode,
  MockPolicy,
  RecordOrder,
  RequestParameter,
} from '@constants/intercept';
import {Playwright} from '@core/playwright';

import {
  getTestFramework,
  PLAYWRIGHT_FRAMEWORK,
} from '../../utils/test-detection';

type Handler = (route: any, req: any) => Promise<void>;

interface FakeTarget {
  route: jest.Mock<
    (pattern: string | RegExp, handler: Handler) => Promise<void>
  >;
  unroute: jest.Mock<
    (pattern: string | RegExp, handler: Handler) => Promise<void>
  >;
  routes: Map<string | RegExp, Handler>;
}

interface FakePage extends FakeTarget {
  isClosed: jest.Mock<() => boolean>;
  context: jest.Mock<() => any>;
  closed: boolean;
}

function createTarget(): FakeTarget {
  const routes = new Map<string | RegExp, Handler>();
  return {
    routes,
    route: jest.fn((pattern: string | RegExp, handler: Handler) => {
      routes.set(pattern, handler);
      return Promise.resolve();
    }),
    unroute: jest.fn((pattern: string | RegExp, handler: Handler) => {
      if (routes.get(pattern) === handler) {
        routes.delete(pattern);
      }
      return Promise.resolve();
    }),
  };
}

function createPage(): FakePage {
  const page = createTarget() as FakePage;
  page.closed = false;
  page.isClosed = jest.fn(() => page.closed);
  page.context = jest.fn(() => createTarget());
  return page;
}

// Invokes the registered route handler as Playwright would and returns the headers passed to route.continue().
async function dispatch(
  target: FakeTarget,
  pattern: string | RegExp,
  request: {url: string; method?: string; headers?: Record<string, string>}
): Promise<Record<string, string>> {
  const handler = target.routes.get(pattern);
  if (!handler) {
    throw new Error(`No route registered for ${pattern}`);
  }

  const route = {continue: jest.fn((_options: {headers?: any}) => undefined)};
  await handler(route, {
    headers: () => request.headers ?? {},
    method: () => request.method ?? 'GET',
    url: () => request.url,
  });

  expect(route.continue).toHaveBeenCalledTimes(1);
  return route.continue.mock.calls[0][0].headers;
}

describe('Playwright', () => {
  const url = 'https://docs.stoobly.com/api';
  const pattern = /docs\.stoobly\.com\/api/;

  test('sets the test framework to playwright on construction', () => {
    expect(new Playwright({urls: []})).toBeInstanceOf(Playwright);
    expect(getTestFramework()).toBe(PLAYWRIGHT_FRAMEWORK);
  });

  describe('page getter', () => {
    test('throws when no page has been set', () => {
      const interceptor = new Playwright({urls: []});
      expect(() => interceptor.page).toThrow('Page is required');
    });

    test('returns the page set via withPage()', () => {
      const page = createPage();
      const interceptor = new Playwright({urls: []}).withPage(page as any);
      expect(interceptor.page).toBe(page);
    });
  });

  describe('enable() on a page', () => {
    let page: FakePage;
    let interceptor: Playwright;

    beforeEach(() => {
      page = createPage();
      interceptor = new Playwright({
        urls: [url, pattern],
        scenarioKey: 'key-1',
        sessionId: 'session-1',
      });
    });

    test('registers a route for each url pattern', async () => {
      await interceptor.withPage(page as any).enable();

      expect(page.route).toHaveBeenCalledTimes(2);
      expect(page.route.mock.calls.map((c) => c[0])).toEqual([url, pattern]);
    });

    test('returns the session id', async () => {
      const sessionId = await interceptor.withPage(page as any).enable();
      expect(sessionId).toBe('session-1');
    });

    test('injects stoobly headers and preserves request headers', async () => {
      await interceptor.withPage(page as any).enable();

      const headers = await dispatch(page, url, {
        url,
        headers: {accept: 'application/json'},
      });

      expect(headers).toEqual(
        expect.objectContaining({
          accept: 'application/json',
          [INTERCEPT_ACTIVE]: '1',
          [SCENARIO_KEY]: 'key-1',
          [SESSION_ID]: 'session-1',
          [REQUEST_SEQUENCE_ID]: expect.any(String),
        })
      );
    });

    test('handles RegExp url patterns', async () => {
      await interceptor.withPage(page as any).enable();

      const headers = await dispatch(page, pattern, {
        url: `${url}/users`,
        method: 'POST',
      });
      expect(headers[SCENARIO_KEY]).toBe('key-1');
    });

    test('adds scenario create-if-missing header when scenario name is set', async () => {
      await interceptor
        .withPage(page as any)
        .enable({scenarioName: 'my scenario'});

      const headers = await dispatch(page, url, {url});
      expect(headers[SCENARIO_NAME]).toBe('my scenario');
      expect(headers[SCENARIO_CREATE_IF_MISSING]).toBe('1');
    });

    test('settings passed to enable() override constructor settings', async () => {
      interceptor = new Playwright({
        urls: [url],
        mode: InterceptMode.record,
        mock: {policy: MockPolicy.All},
      });
      await interceptor
        .withPage(page as any)
        .enable({mode: InterceptMode.mock, mock: {policy: MockPolicy.Found}});

      const headers = await dispatch(page, url, {url});
      expect(headers[PROXY_MODE]).toBe(InterceptMode.mock);
      expect(headers[MOCK_POLICY]).toBe(MockPolicy.Found);
    });

    test('urls passed to enable() replace constructor urls', async () => {
      const otherUrl = 'https://example.com/other';
      await interceptor.withPage(page as any).enable({urls: [otherUrl]});

      expect(page.route).toHaveBeenCalledTimes(1);
      expect(page.route.mock.calls[0][0]).toBe(otherUrl);
    });

    test('applies url-specific match rules', async () => {
      interceptor = new Playwright({
        urls: [
          {
            pattern: url,
            matchRules: [
              {
                modes: [InterceptMode.mock],
                components: RequestParameter.Header,
              },
            ],
          },
        ],
      });
      await interceptor.withPage(page as any).enable();

      const headers = await dispatch(page, url, {url});
      expect(headers[MATCH_RULES]).toBeDefined();
    });

    test('sends overwrite headers only on the first request per pattern', async () => {
      interceptor = new Playwright({
        urls: [url],
        record: {order: RecordOrder.Overwrite},
      });
      await interceptor.withPage(page as any).enable();

      const first = await dispatch(page, url, {url});
      const second = await dispatch(page, url, {url});

      expect(first[RECORD_ORDER]).toBe(RecordOrder.Overwrite);
      expect(first[OVERWRITE_ID]).toBeDefined();
      expect(second[RECORD_ORDER]).toBeUndefined();
      expect(second[OVERWRITE_ID]).toBeUndefined();
    });

    test('does not register duplicate routes when enabled twice', async () => {
      interceptor.withPage(page as any);
      await interceptor.enable();
      await interceptor.enable();

      expect(page.unroute).toHaveBeenCalledTimes(2);
      expect(page.routes.size).toBe(2);
    });

    test('keeps the same session id across repeated enable() calls', async () => {
      interceptor.withPage(page as any);
      const first = await interceptor.enable();
      const second = await interceptor.enable({sessionId: 'ignored'});

      expect(second).toBe(first);
    });

    test('skips a closed page', async () => {
      page.closed = true;
      await interceptor.withPage(page as any).enable();

      expect(page.route).not.toHaveBeenCalled();
    });

    test('warns and continues when route() throws', async () => {
      const warn = jest
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      page.route.mockImplementationOnce(() =>
        Promise.reject(new Error('Target closed'))
      );

      await interceptor.withPage(page as any).enable();

      expect(warn).toHaveBeenCalledWith('Failed to route:', 'Target closed');
      expect(page.routes.size).toBe(1);
      warn.mockRestore();
    });
  });

  describe('enable() on a context', () => {
    test('registers routes on the context', async () => {
      const context = createTarget();
      const interceptor = new Playwright({urls: [url], scenarioKey: 'ctx-key'});

      await interceptor.withContext(context as any).enable();

      expect(context.route).toHaveBeenCalledTimes(1);
      const headers = await dispatch(context, url, {url});
      expect(headers[SCENARIO_KEY]).toBe('ctx-key');
    });

    test('registers routes on both page and context when both are set', async () => {
      const page = createPage();
      const context = createTarget();
      const interceptor = new Playwright({urls: [url]});

      await interceptor
        .withPage(page as any)
        .withContext(context as any)
        .enable();

      expect(page.route).toHaveBeenCalledTimes(1);
      expect(context.route).toHaveBeenCalledTimes(1);
    });

    test('context getter returns null by default', () => {
      expect(new Playwright({urls: []}).context).toBeNull();
    });
  });

  describe('disable()', () => {
    test('unroutes registered handlers and resets the session', async () => {
      const page = createPage();
      const interceptor = new Playwright({urls: [url]});
      interceptor.withPage(page as any);

      const first = await interceptor.enable();
      await interceptor.disable();

      expect(page.unroute).toHaveBeenCalledWith(url, expect.any(Function));
      expect(page.routes.size).toBe(0);

      // A fresh session id is chosen on the next enable()
      const second = await interceptor.enable({sessionId: 'new-session'});
      expect(second).toBe('new-session');
      expect(second).not.toBe(first);
    });

    test('does nothing when interception was never enabled', async () => {
      const page = createPage();
      const interceptor = new Playwright({urls: [url]}).withPage(page as any);

      await interceptor.disable();
      expect(page.unroute).not.toHaveBeenCalled();
    });

    test('unroutes on both page and context', async () => {
      const page = createPage();
      const context = createTarget();
      const interceptor = new Playwright({urls: [url, pattern]});
      interceptor.withPage(page as any).withContext(context as any);

      await interceptor.enable();
      await interceptor.disable();

      expect(page.unroute).toHaveBeenCalledTimes(2);
      expect(context.unroute).toHaveBeenCalledTimes(2);
    });

    test('skips unroute for a page that has closed', async () => {
      const page = createPage();
      const interceptor = new Playwright({urls: [url]}).withPage(page as any);

      await interceptor.enable();
      page.closed = true;
      await interceptor.disable();

      expect(page.unroute).not.toHaveBeenCalled();
    });

    test('warns and continues when unroute() throws', async () => {
      const warn = jest
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      const context = createTarget();
      context.unroute.mockImplementation(() =>
        Promise.reject(new Error('Context closed'))
      );
      const interceptor = new Playwright({urls: [url]}).withContext(
        context as any
      );

      await interceptor.enable();
      await expect(interceptor.disable()).resolves.toBeUndefined();

      expect(warn).toHaveBeenCalledWith('Failed to unroute:', 'Context closed');
      warn.mockRestore();
    });
  });

  describe('switching pages', () => {
    test('registers routes on the new page after withPage() changes it', async () => {
      const page1 = createPage();
      const page2 = createPage();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.withPage(page1 as any).enable();
      interceptor.withPage(page2 as any);
      await interceptor.enable();

      expect(page2.route).toHaveBeenCalledTimes(1);
      // Handlers for the old page are dropped, so it is not unrouted through the new page
      expect(page2.unroute).not.toHaveBeenCalled();
    });

    test('disable() after switching pages unroutes the previous page', async () => {
      const page1 = createPage();
      const page2 = createPage();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForPage(page1 as any);
      await interceptor.enableForPage(page2 as any);
      await interceptor.disable();

      expect(page1.unroute).toHaveBeenCalledTimes(1);
      expect(page1.routes.size).toBe(0);
      expect(page2.routes.size).toBe(0);
    });

    test('switching A -> B -> A leaves one route on A and none after disable()', async () => {
      const pageA = createPage();
      const pageB = createPage();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForPage(pageA as any);
      await interceptor.enableForPage(pageB as any);
      await interceptor.enableForPage(pageA as any);

      expect(pageB.routes.size).toBe(0);
      expect(pageA.routes.size).toBe(1);
      expect(pageA.route).toHaveBeenCalledTimes(2);
      expect(pageA.unroute).toHaveBeenCalledTimes(1);

      await interceptor.disable();

      expect(pageA.routes.size).toBe(0);
      expect(pageB.routes.size).toBe(0);
    });

    test('skips unrouting a previous page that has been closed', async () => {
      const page1 = createPage();
      const page2 = createPage();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForPage(page1 as any);
      page1.closed = true;
      await interceptor.enableForPage(page2 as any);
      await interceptor.disable();

      expect(page1.unroute).not.toHaveBeenCalled();
      expect(page2.routes.size).toBe(0);
    });

    test('switching contexts unroutes the old context and registers on the new one', async () => {
      const context1 = createTarget();
      const context2 = createTarget();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.withContext(context1 as any).enable();
      interceptor.context = context2 as any;
      await interceptor.enable();

      expect(context1.unroute).toHaveBeenCalledTimes(1);
      expect(context1.routes.size).toBe(0);
      expect(context2.unroute).not.toHaveBeenCalled();
      expect(context2.route).toHaveBeenCalledTimes(1);
    });
  });

  describe('switching contexts', () => {
    function createContext() {
      const context = createTarget() as FakeTarget & {
        on: jest.Mock<(event: string, listener: () => void) => void>;
        off: jest.Mock<(event: string, listener: () => void) => void>;
        close: () => void;
        listeners: Set<() => void>;
      };
      context.listeners = new Set();
      context.on = jest.fn((_event: string, listener: () => void) => {
        context.listeners.add(listener);
      });
      context.off = jest.fn((_event: string, listener: () => void) => {
        context.listeners.delete(listener);
      });
      context.close = () => [...context.listeners].forEach((listener) => listener());
      return context;
    }

    test('disable() after switching contexts unroutes the previous context', async () => {
      const context1 = createContext();
      const context2 = createContext();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForContext(context1 as any);
      await interceptor.enableForContext(context2 as any);
      await interceptor.disable();

      expect(context1.unroute).toHaveBeenCalledTimes(1);
      expect(context1.routes.size).toBe(0);
      expect(context2.routes.size).toBe(0);
    });

    test('skips unrouting a previous context that has been closed', async () => {
      const context1 = createContext();
      const context2 = createContext();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForContext(context1 as any);
      context1.close();
      await interceptor.enableForContext(context2 as any);
      await interceptor.disable();

      expect(context1.unroute).not.toHaveBeenCalled();
      expect(context2.routes.size).toBe(0);
    });

    test('removes the close listener from a context once it is switched away from', async () => {
      const context1 = createContext();
      const context2 = createContext();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForContext(context1 as any);
      expect(context1.listeners.size).toBe(1);

      await interceptor.enableForContext(context2 as any);

      expect(context1.listeners.size).toBe(0);
      expect(context2.listeners.size).toBe(1);
    });

    test('removes the close listener when the context closes', async () => {
      const context = createContext();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForContext(context as any);
      context.close();

      expect(context.off).toHaveBeenCalledTimes(1);
      expect(context.listeners.size).toBe(0);
    });

    test('watches each context for close only once', async () => {
      const context = createContext();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.enableForContext(context as any);
      await interceptor.enableForContext(context as any);

      expect(context.on).toHaveBeenCalledTimes(1);
      expect(context.on).toHaveBeenCalledWith('close', expect.any(Function));
    });
  });

  describe('aliases', () => {
    test('enableForPage() sets the page and enables', async () => {
      const page = createPage();
      const interceptor = new Playwright({urls: [url], sessionId: 's'});

      await expect(interceptor.enableForPage(page as any)).resolves.toBe('s');
      expect(interceptor.page).toBe(page);
      expect(page.route).toHaveBeenCalledTimes(1);
    });

    test('enableForContext() sets the context and enables', async () => {
      const context = createTarget();
      const interceptor = new Playwright({urls: [url], sessionId: 's'});

      await expect(interceptor.enableForContext(context as any)).resolves.toBe(
        's'
      );
      expect(interceptor.context).toBe(context);
      expect(context.route).toHaveBeenCalledTimes(1);
    });

    test('deprecated applyToPage() and applyToContext() still work', async () => {
      const page = createPage();
      const context = createTarget();
      const interceptor = new Playwright({urls: [url]});

      await interceptor.applyToPage(page as any);
      await interceptor.applyToContext(context as any);

      expect(page.route).toHaveBeenCalled();
      expect(context.route).toHaveBeenCalled();
    });

    test('deprecated clear() removes routes', async () => {
      const page = createPage();
      const interceptor = new Playwright({urls: [url]}).withPage(page as any);

      await interceptor.apply();
      await interceptor.clear();

      expect(page.routes.size).toBe(0);
    });
  });

  describe('withScenarioNameFromTest()', () => {
    test('builds the scenario name from the file basename and title', async () => {
      const page = createPage();
      const interceptor = new Playwright({urls: [url]})
        .withScenarioNameFromTest({
          file: '/repo/e2e/login.spec.ts',
          title: 'logs in',
        })
        .withPage(page as any);

      await interceptor.enable();
      const headers = await dispatch(page, url, {url});

      expect(headers[SCENARIO_NAME]).toBe('login.spec.ts -- logs in');
    });

    test('falls back to the title when no file is given', async () => {
      const page = createPage();
      const interceptor = new Playwright({urls: [url]})
        .withScenarioNameFromTest({file: '', title: 'only title'})
        .withPage(page as any);

      await interceptor.enable();
      const headers = await dispatch(page, url, {url});

      expect(headers[SCENARIO_NAME]).toBe('only title');
    });
  });
});
