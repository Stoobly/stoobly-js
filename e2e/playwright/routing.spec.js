import { test, expect } from './fixtures/stoobly';

import {
  INTERCEPT_ACTIVE,
  OVERWRITE_ID,
  PROXY_MODE,
  RECORD_ORDER,
  REQUEST_SEQUENCE_ID,
  SCENARIO_CREATE_IF_MISSING,
  SCENARIO_KEY,
  SCENARIO_NAME,
  SESSION_ID,
  InterceptMode,
  RecordOrder,
  RecordPolicy,
} from '../../dist/esm/constants.js';
import { SERVER_URL } from '../server-config';

const headersUrl = `${SERVER_URL}/headers`;
const apiDataUrl = `${SERVER_URL}/api/data`;

const header = (name) => name.toLowerCase();

async function gotoAndReadHeaders(page, url = headersUrl) {
  const responsePromise = page.waitForResponse(
    (response) => response.url().startsWith(url) && response.status() === 200
  );
  await page.goto(url);
  const response = await responsePromise;
  return response.json();
}

async function fetchHeaders(page, url, method = 'GET') {
  return page.evaluate(async ({ url, method }) => {
    const response = await fetch(url, { method });
    return response.json();
  }, { url, method });
}

async function xhrHeaders(page, url, method = 'GET') {
  return page.evaluate(({ url, method }) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.onload = () => resolve(JSON.parse(xhr.responseText));
    xhr.onerror = () => reject(new Error(`XHR ${method} ${url} failed`));
    xhr.send();
  }), { url, method });
}

test.describe('RegExp URL patterns', () => {
  test('intercepts requests matching a RegExp pattern', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, { urls: [/\/headers$/] });

    const body = await gotoAndReadHeaders(page, headersUrl);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
    expect(body[header(SESSION_ID)]).toBeDefined();
  });

  test('does not intercept requests that do not match the RegExp', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, { urls: [/\/headers$/] });

    const body = await gotoAndReadHeaders(page, apiDataUrl);
    expect(body[header(INTERCEPT_ACTIVE)]).toBeUndefined();
    expect(body[header(SESSION_ID)]).toBeUndefined();
  });

  test('accepts a RegExp inside an InterceptorUrl', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, { urls: [{ pattern: /\/api\/data$/ }] });

    const body = await gotoAndReadHeaders(page, apiDataUrl);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
  });

  test('disable() removes RegExp routes', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.withScenarioKey('regexp-key').enableForPage(page, { urls: [/\/headers$/] });
    await stooblyInterceptor.disable();

    const body = await gotoAndReadHeaders(page, headersUrl);
    expect(body[header(INTERCEPT_ACTIVE)]).toBeUndefined();
    expect(body[header(SCENARIO_KEY)]).toBeUndefined();
  });

  test('changing from a RegExp to a string pattern unroutes the RegExp', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, { urls: [/\/api\/data$/] });
    await stooblyInterceptor.enableForPage(page, { urls: [headersUrl] });

    const apiBody = await gotoAndReadHeaders(page, apiDataUrl);
    expect(apiBody[header(INTERCEPT_ACTIVE)]).toBeUndefined();

    const headersBody = await gotoAndReadHeaders(page, headersUrl);
    expect(headersBody[header(INTERCEPT_ACTIVE)]).toBe('1');
  });

  test.describe('record order overwrite', () => {
    test.beforeEach(async ({ page, stooblyInterceptor }) => {
      await stooblyInterceptor.enableForPage(page, {
        mode: InterceptMode.record,
        urls: [/\/headers$/, /\/api\/data$/],
        record: { order: RecordOrder.Overwrite, policy: RecordPolicy.All },
      });
    });

    test('sends overwrite headers once per RegExp pattern', async ({ page }) => {
      const first = await gotoAndReadHeaders(page, headersUrl);
      const second = await gotoAndReadHeaders(page, headersUrl);
      const other = await gotoAndReadHeaders(page, apiDataUrl);

      expect(first[header(RECORD_ORDER)]).toEqual(RecordOrder.Overwrite);
      expect(first[header(OVERWRITE_ID)]).toBeDefined();
      expect(second[header(RECORD_ORDER)]).toBeUndefined();
      expect(second[header(OVERWRITE_ID)]).toBeUndefined();
      expect(other[header(RECORD_ORDER)]).toEqual(RecordOrder.Overwrite);
      expect(other[header(OVERWRITE_ID)]).toEqual(first[header(OVERWRITE_ID)]);
    });

    test('a RegExp matching several URLs only sends overwrite headers once', async ({ page, stooblyInterceptor }) => {
      await stooblyInterceptor.enableForPage(page, {
        mode: InterceptMode.record,
        urls: [/localhost:3000\/(headers|api\/data)$/],
        record: { order: RecordOrder.Overwrite, policy: RecordPolicy.All },
      });

      const first = await gotoAndReadHeaders(page, headersUrl);
      const other = await gotoAndReadHeaders(page, apiDataUrl);

      expect(first[header(RECORD_ORDER)]).toEqual(RecordOrder.Overwrite);
      expect(other[header(RECORD_ORDER)]).toBeUndefined();
      expect(other[header(OVERWRITE_ID)]).toBeUndefined();
    });
  });
});

test.describe('Scenario create if missing', () => {
  test.beforeEach(async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);
  });

  test('is sent with a scenario name set via withScenarioName', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor.withScenarioName('create-me');

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).toEqual('create-me');
    expect(body[header(SCENARIO_CREATE_IF_MISSING)]).toBe('1');
  });

  test('is sent with a scenario name from withScenarioNameFromTest', async ({ page, stooblyInterceptor }, testInfo) => {
    stooblyInterceptor.withScenarioNameFromTest(testInfo);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_CREATE_IF_MISSING)]).toBe('1');
  });

  test('is sent with a scenario name passed to enableForPage()', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, { scenarioName: 'enable-scenario' });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).toEqual('enable-scenario');
    expect(body[header(SCENARIO_CREATE_IF_MISSING)]).toBe('1');
  });

  test('is not sent without a scenario name', async ({ page }) => {
    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_CREATE_IF_MISSING)]).toBeUndefined();
  });

  test('is not sent with only a scenario key', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor.withScenarioKey('key-only');

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_KEY)]).toEqual('key-only');
    expect(body[header(SCENARIO_CREATE_IF_MISSING)]).toBeUndefined();
  });

  test('stops being sent once the scenario name is removed', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor.withScenarioName('temporary').withScenarioName();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).toBeUndefined();
    expect(body[header(SCENARIO_CREATE_IF_MISSING)]).toBeUndefined();
  });
});

test.describe('Page lifecycle', () => {
  test('enableForPage() on a second page intercepts it', async ({ context, page, stooblyInterceptor }) => {
    await stooblyInterceptor.withScenarioKey('switch-key').enableForPage(page);

    const page2 = await context.newPage();
    const sessionId = await stooblyInterceptor.enableForPage(page2);

    const body = await gotoAndReadHeaders(page2);
    expect(body[header(SCENARIO_KEY)]).toEqual('switch-key');
    expect(body[header(SESSION_ID)]).toEqual(String(sessionId));
  });

  test('withPage() then enable() intercepts the new page', async ({ context, page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);

    const page2 = await context.newPage();
    await stooblyInterceptor.withPage(page2).enable();

    const body = await gotoAndReadHeaders(page2);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
  });

  test('disable() after switching pages removes routes from the current page', async ({
    context,
    page,
    stooblyInterceptor,
  }) => {
    await stooblyInterceptor.withScenarioKey('switch-key').enableForPage(page);
    const page2 = await context.newPage();
    await stooblyInterceptor.enableForPage(page2);
    await stooblyInterceptor.disable();

    const body = await gotoAndReadHeaders(page2);
    expect(body[header(INTERCEPT_ACTIVE)]).toBeUndefined();
    expect(body[header(SCENARIO_KEY)]).toBeUndefined();
  });

  test('disable() after switching pages also stops intercepting the previous page', async ({
    context,
    page,
    stooblyInterceptor,
  }) => {
    await stooblyInterceptor.withScenarioKey('switch-key').enableForPage(page);
    const page2 = await context.newPage();
    await stooblyInterceptor.enableForPage(page2);
    await stooblyInterceptor.disable();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_KEY)]).toBeUndefined();
    expect(body[header(SESSION_ID)]).toBeUndefined();
  });

  test('switching pages keeps intercepting the previous page with the current settings', async ({
    context,
    page,
    stooblyInterceptor,
  }) => {
    await stooblyInterceptor.withScenarioKey('first-key').enableForPage(page);
    const page2 = await context.newPage();
    await stooblyInterceptor.withScenarioKey('second-key').enableForPage(page2);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
    expect(body[header(SCENARIO_KEY)]).toEqual('second-key');
  });

  test('disable() succeeds after the page is closed', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);
    await page.close();

    await expect(stooblyInterceptor.disable()).resolves.toBeUndefined();
  });

  test('can enable a new page after the previous page closed', async ({ context, page, stooblyInterceptor }) => {
    await stooblyInterceptor.withScenarioKey('after-close').enableForPage(page);
    await page.close();
    await stooblyInterceptor.disable();

    const page2 = await context.newPage();
    await stooblyInterceptor.enableForPage(page2);

    const body = await gotoAndReadHeaders(page2);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
    expect(body[header(SCENARIO_KEY)]).toEqual('after-close');
  });

  test('disable() after switching contexts also stops intercepting the previous context', async ({
    browser,
    stooblyInterceptor,
  }) => {
    const context1 = await browser.newContext();
    const context2 = await browser.newContext();
    try {
      await stooblyInterceptor.withScenarioKey('context-switch-key').enableForContext(context1);
      await stooblyInterceptor.enableForContext(context2);
      await stooblyInterceptor.disable();

      const body = await gotoAndReadHeaders(await context1.newPage());
      expect(body[header(INTERCEPT_ACTIVE)]).toBeUndefined();
      expect(body[header(SCENARIO_KEY)]).toBeUndefined();
    } finally {
      await context1.close();
      await context2.close();
    }
  });

  test('switching contexts keeps intercepting the previous context', async ({
    browser,
    stooblyInterceptor,
  }) => {
    const context1 = await browser.newContext();
    const context2 = await browser.newContext();
    try {
      await stooblyInterceptor.withScenarioKey('context-key').enableForContext(context1);
      await stooblyInterceptor.enableForContext(context2);

      const body = await gotoAndReadHeaders(await context1.newPage());
      expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
      expect(body[header(SCENARIO_KEY)]).toEqual('context-key');
    } finally {
      await context1.close();
      await context2.close();
    }
  });

  test('switching away from a closed context does not warn', async ({ browser, stooblyInterceptor }) => {
    const context1 = await browser.newContext();
    const context2 = await browser.newContext();
    await stooblyInterceptor.enableForContext(context1);
    await context1.close();

    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
      await stooblyInterceptor.enableForContext(context2);
      await stooblyInterceptor.disable();
    } finally {
      console.warn = originalWarn;
      await context2.close();
    }

    expect(warnings).toEqual([]);
  });

  test('disable() skips a closed context without warning', async ({
    browser,
    stooblyInterceptor,
  }) => {
    const context = await browser.newContext();
    await stooblyInterceptor.enableForContext(context);
    await context.close();

    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
      await expect(stooblyInterceptor.disable()).resolves.toBeUndefined();
    } finally {
      console.warn = originalWarn;
    }

    expect(warnings).toEqual([]);
  });
});

test.describe('Request methods', () => {
  test.beforeEach(async ({ page, stooblyInterceptor }) => {
    // Load a same-origin page before enabling so in-page fetch/XHR avoid CORS
    // and the navigation does not count toward request sequence ids.
    await page.goto(headersUrl);
    await stooblyInterceptor.enableForPage(page, { urls: [headersUrl, apiDataUrl] });
  });

  test('fetch POST requests get Stoobly headers', async ({ page }) => {
    const body = await fetchHeaders(page, headersUrl, 'POST');
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
    expect(body[header(SESSION_ID)]).toBeDefined();
  });

  test('XHR GET requests get Stoobly headers', async ({ page }) => {
    const body = await xhrHeaders(page, headersUrl, 'GET');
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
    expect(body[header(SESSION_ID)]).toBeDefined();
  });

  test('XHR POST requests get Stoobly headers', async ({ page }) => {
    const body = await xhrHeaders(page, apiDataUrl, 'POST');
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
  });

  test('request sequence id is tracked per method', async ({ page }) => {
    const get1 = await fetchHeaders(page, headersUrl, 'GET');
    const post1 = await fetchHeaders(page, headersUrl, 'POST');
    const post2 = await xhrHeaders(page, headersUrl, 'POST');
    const get2 = await xhrHeaders(page, headersUrl, 'GET');

    const seq = header(REQUEST_SEQUENCE_ID);
    expect(get1[seq]).toBe('0');
    expect(post1[seq]).toBe('0');
    expect(post2[seq]).toBe('1');
    expect(get2[seq]).toBe('1');
  });

  test('fetch and XHR share the same sequence counter', async ({ page }) => {
    const first = await xhrHeaders(page, apiDataUrl, 'GET');
    const second = await fetchHeaders(page, apiDataUrl, 'GET');

    const seq = header(REQUEST_SEQUENCE_ID);
    expect(first[seq]).toBe('0');
    expect(second[seq]).toBe('1');
  });
});

test.describe('Deprecated aliases', () => {
  test('applyToPage() intercepts the page and returns the session id', async ({ page, stooblyInterceptor }) => {
    const sessionId = await stooblyInterceptor.applyToPage(page, {
      mode: InterceptMode.mock,
      scenarioKey: 'apply-to-page',
    });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SESSION_ID)]).toEqual(String(sessionId));
    expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.mock);
    expect(body[header(SCENARIO_KEY)]).toEqual('apply-to-page');
  });

  test('applyToContext() intercepts new pages in the context', async ({ context, stooblyInterceptor }) => {
    await stooblyInterceptor.applyToContext(context, { scenarioKey: 'apply-to-context' });

    const newPage = await context.newPage();
    const body = await gotoAndReadHeaders(newPage);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
    expect(body[header(SCENARIO_KEY)]).toEqual('apply-to-context');
  });

  test('apply() uses the page set with withPage()', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.withPage(page).apply({ scenarioKey: 'apply' });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_KEY)]).toEqual('apply');
  });

  test('clear() removes routes added by applyToPage()', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.applyToPage(page, { scenarioKey: 'apply-to-page' });
    await stooblyInterceptor.clear();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(INTERCEPT_ACTIVE)]).toBeUndefined();
    expect(body[header(SCENARIO_KEY)]).toBeUndefined();
  });
});
