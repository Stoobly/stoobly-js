import {
  PROXY_MODE,
  SCENARIO_KEY,
  InterceptMode,
} from '../../dist/esm/constants.js';
import { buildStooblyInterceptor, targetUrl } from './fixtures/stoobly';

import { SERVER_URL } from '../server-config';

// CI reruns this spec once per mode with STOOBLY_INTERCEPT_MODE set, which
// cypress.config.mjs exposes to the browser. Without it, no mode header is sent.
const exposedMode = Cypress.expose('STOOBLY_INTERCEPT_MODE') || undefined;

const header = (name) => name.toLowerCase();

function visitAndReadHeaders() {
  cy.intercept('GET', targetUrl).as('getHeaders');
  cy.visit(SERVER_URL);
  return cy.wait('@getHeaders').its('response.body');
}

describe(`STOOBLY_INTERCEPT_MODE=${exposedMode ?? '(unset)'}`, () => {
  it('is unset or a valid intercept mode', () => {
    if (exposedMode !== undefined) {
      expect(Object.values(InterceptMode)).to.include(exposedMode);
    }
  });

  it('sends the exposed mode as the proxy mode header', () => {
    buildStooblyInterceptor().enable();

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(exposedMode);
    });
  });

  it('keeps the exposed mode when other settings change', () => {
    const interceptor = buildStooblyInterceptor();
    interceptor.enable({ scenarioKey: 'mode-key' });

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(exposedMode);
      expect(body[header(SCENARIO_KEY)]).to.equal('mode-key');
    });
  });

  it('lets the fluent API override the exposed mode', () => {
    const interceptor = buildStooblyInterceptor();
    interceptor.enable();
    interceptor.withInterceptModeDevelop();

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.develop);
    });
  });

  it('lets enable({ mode }) override the exposed mode', () => {
    buildStooblyInterceptor().enable({ mode: InterceptMode.mock });

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(InterceptMode.mock);
    });
  });

  it('restores the exposed mode with withDefaultSettings', () => {
    const interceptor = buildStooblyInterceptor();
    interceptor.enable();
    interceptor.withInterceptModeRecord().withDefaultSettings();

    visitAndReadHeaders().then((body) => {
      expect(body[header(PROXY_MODE)]).to.equal(exposedMode);
    });
  });
});
