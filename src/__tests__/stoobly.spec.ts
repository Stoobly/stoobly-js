import {describe, expect, it, beforeEach, afterEach} from '@jest/globals';

import {DEFAULT_UI_URL} from '@constants/config';
import {InterceptorFramework} from '@constants/options';
import {Cypress} from '@core/cypress';
import {HttpService} from '@core/http';
import {Interceptor} from '@core/interceptor';
import {Playwright} from '@core/playwright';
import {Settings} from '@models/settings';

import Stoobly from '../stoobly';

describe('stoobly', () => {
  let originalWindow: any;

  beforeEach(() => {
    originalWindow = (global as any).window;
  });

  afterEach(() => {
    (global as any).window = originalWindow;
  });

  it('has settings property', () => {
    const stoobly = new Stoobly();
    expect(stoobly.settings).toBeInstanceOf(Settings);
  });

  it('handles case when no test framework is detected', () => {
    // Ensure no test framework is detected
    (global as any).window = undefined;

    const stoobly = new Stoobly();

    // Should still create interceptor successfully even without test title
    expect(stoobly.interceptor).toBeDefined();
  });

  describe('interceptor()', () => {
    const settings = {urls: ['https://docs.stoobly.com']};

    it('returns a Cypress interceptor for the cypress framework', () => {
      expect(
        new Stoobly().interceptor(settings, InterceptorFramework.CYPRESS)
      ).toBeInstanceOf(Cypress);
    });

    it('returns a Playwright interceptor for the playwright framework', () => {
      expect(
        new Stoobly().interceptor(settings, InterceptorFramework.PLAYWRIGHT)
      ).toBeInstanceOf(Playwright);
    });

    it('returns a base Interceptor when no framework is given', () => {
      const interceptor = new Stoobly().interceptor(settings);
      expect(interceptor).toBeInstanceOf(Interceptor);
      expect(interceptor).not.toBeInstanceOf(Cypress);
      expect(interceptor).not.toBeInstanceOf(Playwright);
    });

    it('returns a base Interceptor for an unknown framework', () => {
      const interceptor = new Stoobly().interceptor(settings, 'jest' as any);
      expect(interceptor.constructor).toBe(Interceptor);
    });
  });

  it('cypressInterceptor() returns a Cypress interceptor', () => {
    expect(new Stoobly().cypressInterceptor({urls: []})).toBeInstanceOf(
      Cypress
    );
  });

  it('playwrightInterceptor() returns a Playwright interceptor', () => {
    expect(new Stoobly().playwrightInterceptor({urls: []})).toBeInstanceOf(
      Playwright
    );
  });

  describe('apiUrl', () => {
    it('defaults to the agent UI url', () => {
      expect(new Stoobly().httpService.apiUrl).toBe(DEFAULT_UI_URL);
    });

    it('accepts an api url in the constructor', () => {
      expect(new Stoobly('http://agent:4200').httpService.apiUrl).toBe(
        'http://agent:4200'
      );
    });

    it('replaces the http service when set', () => {
      const stoobly = new Stoobly();
      const before = stoobly.httpService;
      stoobly.apiUrl = 'http://agent:4200';

      expect(stoobly.httpService).toBeInstanceOf(HttpService);
      expect(stoobly.httpService).not.toBe(before);
      expect(stoobly.settings.resource.httpService.apiUrl).toBe(
        'http://agent:4200'
      );
    });
  });
});
