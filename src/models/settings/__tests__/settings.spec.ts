import axios from 'axios';
import {describe, expect, it} from '@jest/globals';

import {DEFAULT_UI_URL} from '@constants/config';
import {SettingsResource, HttpService} from '@core/http';
import {Settings, Scenario} from '@models/settings';

jest.mock('axios');

describe('settings', () => {
  let settings: Settings;

  beforeAll(() => {
    const httpService = new HttpService(DEFAULT_UI_URL);
    const resource = new SettingsResource(httpService);
    settings = new Settings(resource);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('has dump method', async () => {
    await settings.dump();
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it('has summary method', async () => {
    await settings.summary();
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  it('has scenario method', () => {
    const scenario = settings.scenario;
    expect(scenario).toBeInstanceOf(Scenario);
  });
});
