import { InterceptorFramework } from '@constants/options';

import {DEFAULT_UI_URL} from './constants/config';
import {Cypress} from './core/cypress';
import {SettingsResource, HttpService} from './core/http';
import {Interceptor} from './core/interceptor';
import {Playwright} from './core/playwright';
import {Settings} from './models/settings';
import { InterceptorSettings } from './types';
import { TestFramework } from './utils/test-detection';

export default class Stoobly {
  httpService: HttpService;

  constructor(apiUrl: string = DEFAULT_UI_URL) {
    this.httpService = new HttpService(apiUrl);
  }

  get settings() {
    const resource = new SettingsResource(this.httpService);
    return new Settings(resource);
  }

  set apiUrl(url: string) {
    this.httpService = new HttpService(url);
  }

  cypressInterceptor(settings: InterceptorSettings) {
    return new Cypress(settings);
  }

  interceptor(settings: InterceptorSettings, framework?: TestFramework) {
    if (framework === InterceptorFramework.CYPRESS) {
      return new Cypress(settings);
    }

    if (framework === InterceptorFramework.PLAYWRIGHT) {
      return new Playwright(settings);
    }

    return new Interceptor(settings);
  }

  playwrightInterceptor(settings: InterceptorSettings) {
    return new Playwright(settings);
  }
}
