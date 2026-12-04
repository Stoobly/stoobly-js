import { test, expect } from './fixtures/stoobly';

import {
  INTERCEPT_ACTIVE,
  MOCK_POLICY,
  OPENAPI_SPECIFICATION_PATH,
  PROXY_MODE,
  PUBLIC_DIRECTORY_PATH,
  RESPONSE_FIXTURES_PATH,
  SCENARIO_KEY,
  SCENARIO_NAME,
  SESSION_ID,
  TEST_POLICY,
  TEST_STRATEGY,
  InterceptMode,
  MockPolicy,
  TestPolicy,
  TestStrategy,
} from '../../dist/esm/constants.js';
import Stoobly from '../../dist/esm/stoobly.js';
import { SERVER_URL } from '../server-config';

const targetUrl = `${SERVER_URL}/headers`;

// Must match the basename of this file; withScenarioNameFromTest() strips directories.
const specBasename = 'settings.spec.js';
const scenarioNameDelimiter = ' -- ';

const header = (name) => name.toLowerCase();

async function gotoAndReadHeaders(page, url = targetUrl) {
  const responsePromise = page.waitForResponse(
    (response) => response.url().startsWith(url) && response.status() === 200
  );
  await page.goto(url);
  const response = await responsePromise;
  return response.json();
}

test.describe('Intercept active', () => {
  test('sends the intercept active header while enabled', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
  });

  test('keeps the intercept active header after withDefaultSettings', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioKey('to-be-reset').withDefaultSettings();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(INTERCEPT_ACTIVE)]).toBe('1');
    expect(body[header(SCENARIO_KEY)]).toBeUndefined();
  });
});

test.describe('Intercept mode', () => {
  test.beforeEach(async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);
  });

  test('withInterceptModeDevelop sends develop mode', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor.withInterceptModeDevelop();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.develop);
  });

  test('withInterceptModeMock sends mock mode', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor.withInterceptModeMock();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.mock);
  });

  test('withInterceptMode(test) sends test mode', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor.withInterceptMode(InterceptMode.test);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.test);
  });
});

test.describe('Mock settings', () => {
  for (const policy of Object.values(MockPolicy)) {
    test(`should send mock policy header when policy is "${policy}"`, async ({ page, stooblyInterceptor }) => {
      await stooblyInterceptor.enableForPage(page, {
        mode: InterceptMode.mock,
        mock: { policy },
      });

      const body = await gotoAndReadHeaders(page);
      expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.mock);
      expect(body[header(MOCK_POLICY)]).toEqual(policy);
    });
  }

  test('should send mock policy header set via withMockPolicy', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withInterceptModeMock().withMockPolicy(MockPolicy.Found);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(MOCK_POLICY)]).toEqual(MockPolicy.Found);
  });

  test('should not send mock policy header when policy is not provided', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, { mode: InterceptMode.mock });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(MOCK_POLICY)]).toBeUndefined();
  });

  test('withMockPolicy() without a value removes the header', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, {
      mode: InterceptMode.mock,
      mock: { policy: MockPolicy.All },
    });
    stooblyInterceptor.withMockPolicy();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(MOCK_POLICY)]).toBeUndefined();
  });
});

test.describe('Test settings', () => {
  for (const strategy of Object.values(TestStrategy)) {
    test(`should send test strategy header when strategy is "${strategy}"`, async ({ page, stooblyInterceptor }) => {
      await stooblyInterceptor.enableForPage(page, {
        mode: InterceptMode.test,
        test: { strategy },
      });

      const body = await gotoAndReadHeaders(page);
      expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.test);
      expect(body[header(TEST_STRATEGY)]).toEqual(strategy);
    });
  }

  for (const policy of Object.values(TestPolicy)) {
    test(`should send test policy header when policy is "${policy}"`, async ({ page, stooblyInterceptor }) => {
      await stooblyInterceptor.enableForPage(page, {
        mode: InterceptMode.test,
        test: { policy },
      });

      const body = await gotoAndReadHeaders(page);
      expect(body[header(TEST_POLICY)]).toEqual(policy);
    });
  }

  test('should send test policy and strategy together', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, {
      mode: InterceptMode.test,
      test: { policy: TestPolicy.Found, strategy: TestStrategy.Contract },
    });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(TEST_POLICY)]).toEqual(TestPolicy.Found);
    expect(body[header(TEST_STRATEGY)]).toEqual(TestStrategy.Contract);
  });

  test('should send test headers set via the fluent API', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor
      .withInterceptMode(InterceptMode.test)
      .withTestPolicy(TestPolicy.None)
      .withTestStrategy(TestStrategy.Fuzzy);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.test);
    expect(body[header(TEST_POLICY)]).toEqual(TestPolicy.None);
    expect(body[header(TEST_STRATEGY)]).toEqual(TestStrategy.Fuzzy);
  });

  test('should not send test headers when not provided', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, { mode: InterceptMode.test });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(TEST_POLICY)]).toBeUndefined();
    expect(body[header(TEST_STRATEGY)]).toBeUndefined();
  });

  test('withTestStrategy() and withTestPolicy() without a value remove the headers', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page, {
      mode: InterceptMode.test,
      test: { policy: TestPolicy.Found, strategy: TestStrategy.Diff },
    });
    stooblyInterceptor.withTestStrategy().withTestPolicy();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(TEST_POLICY)]).toBeUndefined();
    expect(body[header(TEST_STRATEGY)]).toBeUndefined();
  });

  test('test strategy passed to enableForPage() overrides the fluent value', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor.withTestStrategy(TestStrategy.Diff);
    await stooblyInterceptor.enableForPage(page, { test: { strategy: TestStrategy.Custom } });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(TEST_STRATEGY)]).toEqual(TestStrategy.Custom);
  });
});

test.describe('Path settings', () => {
  const openApiSpecificationPath = '/fluent-openapi.yaml';
  const publicDirectoryPath = '/fluent-public';
  const responseFixturesPath = '/fluent-fixtures';

  test.beforeEach(async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);
  });

  test('should send path headers set via the fluent API', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor
      .withOpenApiSpecificationPath(openApiSpecificationPath)
      .withPublicDirectoryPath(publicDirectoryPath)
      .withResponseFixturesPath(responseFixturesPath);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(OPENAPI_SPECIFICATION_PATH)]).toEqual(openApiSpecificationPath);
    expect(body[header(PUBLIC_DIRECTORY_PATH)]).toEqual(publicDirectoryPath);
    expect(body[header(RESPONSE_FIXTURES_PATH)]).toEqual(responseFixturesPath);
  });

  test('path setters without a value remove the headers', async ({ page, stooblyInterceptor }) => {
    stooblyInterceptor
      .withOpenApiSpecificationPath(openApiSpecificationPath)
      .withPublicDirectoryPath(publicDirectoryPath)
      .withResponseFixturesPath(responseFixturesPath)
      .withOpenApiSpecificationPath()
      .withPublicDirectoryPath()
      .withResponseFixturesPath();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(OPENAPI_SPECIFICATION_PATH)]).toBeUndefined();
    expect(body[header(PUBLIC_DIRECTORY_PATH)]).toBeUndefined();
    expect(body[header(RESPONSE_FIXTURES_PATH)]).toBeUndefined();
  });
});

test.describe('Scenario name delimiter', () => {
  test('joins the spec basename and test title with " -- "', async ({ page, stooblyInterceptor }, testInfo) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioNameFromTest(testInfo);

    const body = await gotoAndReadHeaders(page);
    const scenarioName = body[header(SCENARIO_NAME)];

    expect(scenarioName).toEqual(`${specBasename}${scenarioNameDelimiter}${testInfo.title}`);
  });

  test('drops directories from the spec path', async ({ page, stooblyInterceptor }, testInfo) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioNameFromTest(testInfo);

    const body = await gotoAndReadHeaders(page);
    const scenarioName = body[header(SCENARIO_NAME)];

    expect(testInfo.file).toContain('/');
    expect(scenarioName.startsWith(`${specBasename}${scenarioNameDelimiter}`)).toBe(true);
    expect(scenarioName).not.toContain('/');
    expect(scenarioName).not.toContain('\\');
  });

  test('keeps a title -- that already contains the delimiter', async ({ page, stooblyInterceptor }, testInfo) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioNameFromTest(testInfo);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).toEqual(
      `${specBasename} -- keeps a title -- that already contains the delimiter`
    );
  });

  test('uses only the leaf test title, not describe titles', async ({ page, stooblyInterceptor }, testInfo) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioNameFromTest(testInfo);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).not.toContain('Scenario name delimiter');
  });

  test('falls back to the title when no file is given', async ({ page, stooblyInterceptor }, testInfo) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioNameFromTest({ file: '', title: testInfo.title });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).toEqual(testInfo.title);
  });

  test('falls back to the basename when no title is given', async ({ page, stooblyInterceptor }, testInfo) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioNameFromTest({ file: testInfo.file, title: '' });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).toEqual(specBasename);
  });

  test('replaces a scenario name set earlier with withScenarioName', async ({ page, stooblyInterceptor }, testInfo) => {
    await stooblyInterceptor.enableForPage(page);
    stooblyInterceptor.withScenarioName('earlier-name').withScenarioNameFromTest(testInfo);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_NAME)]).toEqual(`${specBasename}${scenarioNameDelimiter}${testInfo.title}`);
  });
});

test.describe('Session id', () => {
  test('sends the session id returned by enableForPage()', async ({ page, stooblyInterceptor }) => {
    const sessionId = await stooblyInterceptor.enableForPage(page);

    const body = await gotoAndReadHeaders(page);
    expect(sessionId).toBeTruthy();
    expect(body[header(SESSION_ID)]).toEqual(String(sessionId));
  });

  test('uses the session id passed to enableForPage()', async ({ page, stooblyInterceptor }) => {
    const sessionId = await stooblyInterceptor.enableForPage(page, { sessionId: 'explicit-session' });

    const body = await gotoAndReadHeaders(page);
    expect(sessionId).toEqual('explicit-session');
    expect(body[header(SESSION_ID)]).toEqual('explicit-session');
  });

  test('uses the session id set via withSessionId before enabling', async ({ page, stooblyInterceptor }) => {
    const sessionId = await stooblyInterceptor
      .withSessionId('fluent-session')
      .enableForPage(page);

    const body = await gotoAndReadHeaders(page);
    expect(sessionId).toEqual('fluent-session');
    expect(body[header(SESSION_ID)]).toEqual('fluent-session');
  });

  test('keeps the same session id when enabled again without disable()', async ({ page, stooblyInterceptor }) => {
    const first = await stooblyInterceptor.enableForPage(page);
    const second = await stooblyInterceptor.enableForPage(page, { sessionId: 'ignored-session' });

    const body = await gotoAndReadHeaders(page);
    expect(second).toEqual(first);
    expect(body[header(SESSION_ID)]).toEqual(String(first));
  });
});

test.describe('Constructor settings', () => {
  function buildInterceptor() {
    return new Stoobly().playwrightInterceptor({
      urls: [targetUrl],
      mode: InterceptMode.test,
      scenarioKey: 'ctor-key',
      test: { policy: TestPolicy.Found, strategy: TestStrategy.Fuzzy },
      mock: { policy: MockPolicy.None },
    });
  }

  test('sends constructor settings by default', async ({ page }) => {
    const interceptor = buildInterceptor();
    await interceptor.enableForPage(page);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(PROXY_MODE)]).toEqual(InterceptMode.test);
    expect(body[header(SCENARIO_KEY)]).toEqual('ctor-key');
    expect(body[header(TEST_POLICY)]).toEqual(TestPolicy.Found);
    expect(body[header(TEST_STRATEGY)]).toEqual(TestStrategy.Fuzzy);
    expect(body[header(MOCK_POLICY)]).toEqual(MockPolicy.None);
  });

  test('fluent values override constructor settings', async ({ page }) => {
    const interceptor = buildInterceptor()
      .withScenarioKey('fluent-key')
      .withTestStrategy(TestStrategy.Diff);
    await interceptor.enableForPage(page);

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_KEY)]).toEqual('fluent-key');
    expect(body[header(TEST_STRATEGY)]).toEqual(TestStrategy.Diff);
  });

  test('settings passed to enableForPage() override fluent and constructor values', async ({ page }) => {
    const interceptor = buildInterceptor()
      .withScenarioKey('fluent-key')
      .withTestStrategy(TestStrategy.Diff);
    await interceptor.enableForPage(page, {
      scenarioKey: 'enable-key',
      test: { strategy: TestStrategy.Contract },
    });

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_KEY)]).toEqual('enable-key');
    expect(body[header(TEST_STRATEGY)]).toEqual(TestStrategy.Contract);
  });

  test('withDefaultSettings restores constructor settings', async ({ page }) => {
    const interceptor = buildInterceptor();
    await interceptor.enableForPage(page);
    interceptor.withScenarioKey('fluent-key').withTestStrategy(TestStrategy.Diff).withDefaultSettings();

    const body = await gotoAndReadHeaders(page);
    expect(body[header(SCENARIO_KEY)]).toEqual('ctor-key');
    expect(body[header(TEST_STRATEGY)]).toEqual(TestStrategy.Fuzzy);
  });
});
