import { test, expect } from './fixtures/stoobly';

import { PROXY_MODE, InterceptMode } from '../../dist/esm/constants.js';
import { SERVER_URL } from '../server-config';

const targetUrl = `${SERVER_URL}/headers`;
const envMode = process.env.STOOBLY_INTERCEPT_MODE;

// CI reruns this spec with STOOBLY_INTERCEPT_MODE set; the fixture passes it as `mode`.
test.describe('STOOBLY_INTERCEPT_MODE', () => {
  test.skip(!envMode, 'STOOBLY_INTERCEPT_MODE is not set');

  test('is a valid intercept mode', () => {
    expect(Object.values(InterceptMode)).toContain(envMode);
  });

  test('sends the mode from the environment', async ({ page, stooblyInterceptor }) => {
    await stooblyInterceptor.enableForPage(page);

    const responsePromise = page.waitForResponse(
      (response) => response.url().startsWith(targetUrl) && response.status() === 200
    );
    await page.goto(targetUrl);
    const body = await (await responsePromise).json();

    expect(body[PROXY_MODE.toLowerCase()]).toEqual(envMode);
  });
});
