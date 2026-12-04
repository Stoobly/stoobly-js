import {
  INTERCEPT_ACTIVE,
  MOCK_POLICY,
  OPENAPI_SPECIFICATION_PATH,
  PROXY_MODE,
  PUBLIC_DIRECTORY_PATH,
  RESPONSE_FIXTURES_PATH,
  SCENARIO_CREATE_IF_MISSING,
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
import { stoobly, targetUrl } from './fixtures/stoobly';

import { SERVER_URL } from '../server-config';

const apiDataUrl = `${SERVER_URL}/api/data`;

// Must match the basename of this file; withScenarioNameFromTest() strips directories.
const specBasename = 'settings.spec.js';
const scenarioNameDelimiter = ' -- ';

const header = (name) => name.toLowerCase();

// A fresh interceptor per test keeps fluent settings from leaking between tests.
const buildInterceptor = (settings = {}) => stoobly.cypressInterceptor({
  urls: [targetUrl],
  ...settings,
});

// Visits the test page, which fetches /headers on load, and yields the echoed request headers.
function visitAndReadHeaders(alias = 'getHeaders') {
  cy.intercept('GET', targetUrl).as(alias);
  cy.visit(SERVER_URL);
  return cy.wait(`@${alias}`).its('response.body');
}

// Sends a request from the page with fetch or XHR and yields the echoed request headers.
function requestAndReadHeaders(url, { method = 'GET', client = 'fetch', alias = 'request' } = {}) {
  cy.intercept(method, url).as(alias);
  cy.window().then((win) => {
    if (client === 'xhr') {
      const xhr = new win.XMLHttpRequest();
      xhr.open(method, url);
      xhr.send(method === 'GET' ? null : '{}');
    } else {
      win.fetch(url, { method, body: method === 'GET' ? undefined : '{}' });
    }
  });
  return cy.wait(`@${alias}`).its('response.body');
}

describe('Intercept active', () => {
  it('sends the intercept active header while enabled', () => {
    buildInterceptor().enable();

    visitAndReadHeaders().then((body) => {
      expect(body[header(INTERCEPT_ACTIVE)]).to.equal('1');
    });
  });

  it('keeps the intercept active header after withDefaultSettings', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor.withScenarioKey('to-be-reset').withDefaultSettings();

    visitAndReadHeaders().then((body) => {
      expect(body[header(INTERCEPT_ACTIVE)]).to.equal('1');
      expect(body[header(SCENARIO_KEY)]).to.be.undefined;
    });
  });
});

describe('Intercept mode', () => {
  const cases = [
    ['withInterceptModeDevelop', (i) => i.withInterceptModeDevelop(), InterceptMode.develop],
    ['withInterceptModeMock', (i) => i.withInterceptModeMock(), InterceptMode.mock],
    ['withInterceptModeRecord', (i) => i.withInterceptModeRecord(), InterceptMode.record],
    ['withInterceptMode(test)', (i) => i.withInterceptMode(InterceptMode.test), InterceptMode.test],
  ];

  cases.forEach(([name, apply, mode]) => {
    it(`${name} sends ${mode} mode`, () => {
      const interceptor = buildInterceptor();
      interceptor.enable();
      apply(interceptor);

      visitAndReadHeaders().then((body) => {
        expect(body[header(PROXY_MODE)]).to.equal(mode);
      });
    });
  });

  Object.values(InterceptMode).forEach((mode) => {
    it(`enable({ mode: ${mode} }) sends ${mode} mode`, () => {
      buildInterceptor().enable({ mode });

      visitAndReadHeaders().then((body) => {
        expect(body[header(PROXY_MODE)]).to.equal(mode);
      });
    });
  });
});

describe('Mock settings', () => {
  Object.values(MockPolicy).forEach((policy) => {
    it(`should send mock policy header when policy is "${policy}"`, () => {
      buildInterceptor().enable({ mode: InterceptMode.mock, mock: { policy } });

      visitAndReadHeaders().then((body) => {
        expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.mock);
        expect(body[header(MOCK_POLICY)]).to.equal(policy);
      });
    });
  });

  it('should send mock policy header set via withMockPolicy', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor.withInterceptModeMock().withMockPolicy(MockPolicy.Found);

    visitAndReadHeaders().then((body) => {
      expect(body[header(MOCK_POLICY)]).to.equal(MockPolicy.Found);
    });
  });

  it('should not send mock policy header when policy is not provided', () => {
    buildInterceptor().enable({ mode: InterceptMode.mock });

    visitAndReadHeaders().then((body) => {
      expect(body[header(MOCK_POLICY)]).to.be.undefined;
    });
  });

  it('withMockPolicy() without a value removes the header', () => {
    const interceptor = buildInterceptor();
    interceptor.enable({ mode: InterceptMode.mock, mock: { policy: MockPolicy.All } });
    interceptor.withMockPolicy();

    visitAndReadHeaders().then((body) => {
      expect(body[header(MOCK_POLICY)]).to.be.undefined;
    });
  });
});

describe('Test settings', () => {
  Object.values(TestStrategy).forEach((strategy) => {
    it(`should send test strategy header when strategy is "${strategy}"`, () => {
      buildInterceptor().enable({ mode: InterceptMode.test, test: { strategy } });

      visitAndReadHeaders().then((body) => {
        expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.test);
        expect(body[header(TEST_STRATEGY)]).to.equal(strategy);
      });
    });
  });

  Object.values(TestPolicy).forEach((policy) => {
    it(`should send test policy header when policy is "${policy}"`, () => {
      buildInterceptor().enable({ mode: InterceptMode.test, test: { policy } });

      visitAndReadHeaders().then((body) => {
        expect(body[header(TEST_POLICY)]).to.equal(policy);
      });
    });
  });

  it('should send test headers set via the fluent API', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor
      .withInterceptMode(InterceptMode.test)
      .withTestPolicy(TestPolicy.None)
      .withTestStrategy(TestStrategy.Fuzzy);

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.test);
      expect(body[header(TEST_POLICY)]).to.equal(TestPolicy.None);
      expect(body[header(TEST_STRATEGY)]).to.equal(TestStrategy.Fuzzy);
    });
  });

  it('should not send test headers when not provided', () => {
    buildInterceptor().enable({ mode: InterceptMode.test });

    visitAndReadHeaders().then((body) => {
      expect(body[header(TEST_POLICY)]).to.be.undefined;
      expect(body[header(TEST_STRATEGY)]).to.be.undefined;
    });
  });

  it('withTestStrategy() and withTestPolicy() without a value remove the headers', () => {
    const interceptor = buildInterceptor();
    interceptor.enable({
      mode: InterceptMode.test,
      test: { policy: TestPolicy.Found, strategy: TestStrategy.Diff },
    });
    interceptor.withTestStrategy().withTestPolicy();

    visitAndReadHeaders().then((body) => {
      expect(body[header(TEST_POLICY)]).to.be.undefined;
      expect(body[header(TEST_STRATEGY)]).to.be.undefined;
    });
  });
});

describe('Path settings', () => {
  const openApiSpecificationPath = '/fluent-openapi.yaml';
  const publicDirectoryPath = '/fluent-public';
  const responseFixturesPath = '/fluent-fixtures';

  it('should send path headers set via the fluent API', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor
      .withOpenApiSpecificationPath(openApiSpecificationPath)
      .withPublicDirectoryPath(publicDirectoryPath)
      .withResponseFixturesPath(responseFixturesPath);

    visitAndReadHeaders().then((body) => {
      expect(body[header(OPENAPI_SPECIFICATION_PATH)]).to.equal(openApiSpecificationPath);
      expect(body[header(PUBLIC_DIRECTORY_PATH)]).to.equal(publicDirectoryPath);
      expect(body[header(RESPONSE_FIXTURES_PATH)]).to.equal(responseFixturesPath);
    });
  });

  it('path setters without a value remove the headers', () => {
    const interceptor = buildInterceptor({
      openApiSpecificationPath: '/ctor-openapi.yaml',
      publicDirectoryPath: '/ctor-public',
      responseFixturesPath: '/ctor-fixtures',
    });
    interceptor.enable();
    interceptor
      .withOpenApiSpecificationPath()
      .withPublicDirectoryPath()
      .withResponseFixturesPath();

    visitAndReadHeaders().then((body) => {
      expect(body[header(OPENAPI_SPECIFICATION_PATH)]).to.be.undefined;
      expect(body[header(PUBLIC_DIRECTORY_PATH)]).to.be.undefined;
      expect(body[header(RESPONSE_FIXTURES_PATH)]).to.be.undefined;
    });
  });
});

describe('Scenario name from test', () => {
  // Swaps Cypress.spec only while withScenarioNameFromTest() reads it.
  const withSpec = (spec, fn) => {
    const original = Cypress.spec;
    Cypress.spec = spec;
    try {
      fn();
    } finally {
      Cypress.spec = original;
    }
  };

  it('joins the spec basename and test title with " -- "', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor.withScenarioNameFromTest();

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_NAME)]).to.equal(
        `${specBasename}${scenarioNameDelimiter}${Cypress.currentTest.title}`
      );
      // A scenario name also asks the agent to create the scenario if it is missing.
      expect(body[header(SCENARIO_CREATE_IF_MISSING)]).to.equal('1');
    });
  });

  it('keeps a title -- that already contains the delimiter', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor.withScenarioNameFromTest();

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_NAME)]).to.equal(
        `${specBasename} -- keeps a title -- that already contains the delimiter`
      );
    });
  });

  it('uses only the leaf test title, not describe titles', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor.withScenarioNameFromTest();

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_NAME)]).not.to.contain('Scenario name from test');
    });
  });

  it('falls back to spec.relative and drops directories', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    withSpec({ name: '', relative: 'e2e/cypress/nested/relative.spec.js' }, () => {
      interceptor.withScenarioNameFromTest();
    });

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_NAME)]).to.equal(
        `relative.spec.js${scenarioNameDelimiter}${Cypress.currentTest.title}`
      );
    });
  });

  it('falls back to spec.absolute and drops directories', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    withSpec({ absolute: '/repo/e2e/cypress/absolute.spec.js' }, () => {
      interceptor.withScenarioNameFromTest();
    });

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_NAME)]).to.equal(
        `absolute.spec.js${scenarioNameDelimiter}${Cypress.currentTest.title}`
      );
    });
  });

  it('falls back to the title when no spec file is known', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    withSpec({}, () => {
      interceptor.withScenarioNameFromTest();
    });

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_NAME)]).to.equal(Cypress.currentTest.title);
    });
  });

  it('replaces a scenario name set earlier with withScenarioName', () => {
    const interceptor = buildInterceptor();
    interceptor.enable();
    interceptor.withScenarioName('earlier-name').withScenarioNameFromTest();

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_NAME)]).to.equal(
        `${specBasename}${scenarioNameDelimiter}${Cypress.currentTest.title}`
      );
    });
  });
});

describe('Session id', () => {
  it('sends the session id returned by enable()', () => {
    const sessionId = buildInterceptor().enable();

    visitAndReadHeaders().then((body) => {
      expect(sessionId).to.be.a('string').and.not.be.empty;
      expect(body[header(SESSION_ID)]).to.equal(sessionId);
    });
  });

  it('uses the session id passed to enable()', () => {
    const sessionId = buildInterceptor().enable({ sessionId: 'explicit-session' });

    visitAndReadHeaders().then((body) => {
      expect(sessionId).to.equal('explicit-session');
      expect(body[header(SESSION_ID)]).to.equal('explicit-session');
    });
  });

  it('uses the session id set via withSessionId before enabling', () => {
    const sessionId = buildInterceptor().withSessionId('fluent-session').enable();

    visitAndReadHeaders().then((body) => {
      expect(sessionId).to.equal('fluent-session');
      expect(body[header(SESSION_ID)]).to.equal('fluent-session');
    });
  });

  it('uses the session id from the constructor', () => {
    const sessionId = buildInterceptor({ sessionId: 'ctor-session' }).enable();

    visitAndReadHeaders().then((body) => {
      expect(sessionId).to.equal('ctor-session');
      expect(body[header(SESSION_ID)]).to.equal('ctor-session');
    });
  });

  it('keeps the same session id when enabled again without disable()', () => {
    const interceptor = buildInterceptor();
    const first = interceptor.enable();
    const second = interceptor.enable({ sessionId: 'ignored-session' });

    visitAndReadHeaders().then((body) => {
      expect(second).to.equal(first);
      expect(body[header(SESSION_ID)]).to.equal(first);
    });
  });

  it('starts a new session with the given id after disable()', () => {
    const interceptor = buildInterceptor();
    const first = interceptor.enable({ sessionId: 'first-session' });
    interceptor.disable();
    const second = interceptor.enable({ sessionId: 'second-session' });

    visitAndReadHeaders().then((body) => {
      expect(first).to.equal('first-session');
      expect(second).to.equal('second-session');
      expect(body[header(SESSION_ID)]).to.equal('second-session');
    });
  });
});

describe('Constructor settings', () => {
  const ctorSettings = {
    mode: InterceptMode.test,
    scenarioKey: 'ctor-key',
    test: { policy: TestPolicy.Found, strategy: TestStrategy.Fuzzy },
    mock: { policy: MockPolicy.None },
  };

  it('sends constructor settings by default', () => {
    buildInterceptor(ctorSettings).enable();

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.test);
      expect(body[header(SCENARIO_KEY)]).to.equal('ctor-key');
      expect(body[header(TEST_POLICY)]).to.equal(TestPolicy.Found);
      expect(body[header(TEST_STRATEGY)]).to.equal(TestStrategy.Fuzzy);
      expect(body[header(MOCK_POLICY)]).to.equal(MockPolicy.None);
    });
  });

  it('fluent values override constructor settings', () => {
    buildInterceptor(ctorSettings)
      .withInterceptModeMock()
      .withScenarioKey('fluent-key')
      .withTestStrategy(TestStrategy.Diff)
      .enable();

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.mock);
      expect(body[header(SCENARIO_KEY)]).to.equal('fluent-key');
      expect(body[header(TEST_STRATEGY)]).to.equal(TestStrategy.Diff);
    });
  });

  it('settings passed to enable() override fluent and constructor values', () => {
    buildInterceptor(ctorSettings)
      .withInterceptModeMock()
      .withScenarioKey('fluent-key')
      .withTestStrategy(TestStrategy.Diff)
      .enable({
        mode: InterceptMode.record,
        scenarioKey: 'enable-key',
        test: { strategy: TestStrategy.Contract },
      });

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.record);
      expect(body[header(SCENARIO_KEY)]).to.equal('enable-key');
      expect(body[header(TEST_STRATEGY)]).to.equal(TestStrategy.Contract);
    });
  });

  it('withDefaultSettings restores constructor settings', () => {
    const interceptor = buildInterceptor(ctorSettings);
    interceptor.enable();
    interceptor
      .withInterceptModeMock()
      .withScenarioKey('fluent-key')
      .withTestStrategy(TestStrategy.Diff)
      .withDefaultSettings();

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.test);
      expect(body[header(SCENARIO_KEY)]).to.equal('ctor-key');
      expect(body[header(TEST_STRATEGY)]).to.equal(TestStrategy.Fuzzy);
      expect(body[header(INTERCEPT_ACTIVE)]).to.equal('1');
    });
  });
});

describe('RegExp URL patterns', () => {
  it('sends headers for requests matching a RegExp pattern', () => {
    stoobly.cypressInterceptor({ urls: [/\/headers$/] }).enable({ scenarioKey: 'regexp-key' });

    visitAndReadHeaders().then((body) => {
      expect(body[header(SCENARIO_KEY)]).to.equal('regexp-key');
      expect(body[header(SESSION_ID)]).to.exist;
    });
  });

  it('does not send headers for requests outside the RegExp pattern', () => {
    stoobly.cypressInterceptor({ urls: [/\/headers$/] }).enable({ scenarioKey: 'regexp-key' });

    cy.visit(SERVER_URL);
    requestAndReadHeaders(apiDataUrl).then((body) => {
      expect(body[header(SCENARIO_KEY)]).to.be.undefined;
      expect(body[header(SESSION_ID)]).to.be.undefined;
    });
  });

  it('supports InterceptorUrl objects with a RegExp pattern', () => {
    stoobly.cypressInterceptor({ urls: [{ pattern: /\/api\/.+/ }] }).enable({ scenarioKey: 'regexp-object' });

    cy.visit(SERVER_URL);
    requestAndReadHeaders(apiDataUrl).then((body) => {
      expect(body[header(SCENARIO_KEY)]).to.equal('regexp-object');
    });
  });
});

describe('Request methods and clients', () => {
  const cases = [
    { method: 'POST', client: 'fetch' },
    { method: 'GET', client: 'xhr' },
    { method: 'POST', client: 'xhr' },
  ];

  cases.forEach(({ method, client }) => {
    it(`sends headers on ${method} requests made with ${client}`, () => {
      buildInterceptor({ urls: [targetUrl, apiDataUrl] }).enable({
        mode: InterceptMode.record,
        scenarioKey: 'method-key',
      });

      cy.visit(SERVER_URL);
      requestAndReadHeaders(apiDataUrl, { method, client }).then((body) => {
        expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.record);
        expect(body[header(SCENARIO_KEY)]).to.equal('method-key');
        expect(body[header(SESSION_ID)]).to.exist;
      });
    });
  });
});
