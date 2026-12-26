import axios from 'axios';
import {afterEach, describe, expect, it, jest} from '@jest/globals';

import {SettingsResource, HttpService} from '@core/http';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('HttpService', () => {
  const apiUrl = 'http://localhost:4200/api/v1/admin';
  const service = new HttpService(apiUrl);
  const options = {timeout: 1000};

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('exposes axios as the http client', () => {
    expect(service.httpService).toBe(axios);
  });

  describe('buildUrl()', () => {
    it('joins path components including numbers', () => {
      expect(service.buildUrl(apiUrl, ['requests', 12, 'responses'])).toBe(
        `${apiUrl}/requests/12/responses`
      );
    });

    it('appends query params', () => {
      expect(service.buildUrl(apiUrl, ['settings'], {a: '1', b: 'two'})).toBe(
        `${apiUrl}/settings?a=1&b=two`
      );
    });

    it('returns the api url when there are no path components', () => {
      expect(service.buildUrl(apiUrl, [])).toBe(apiUrl);
    });
  });

  describe('request methods', () => {
    it('index() sends GET with query params and options', async () => {
      await service.index(['requests'], {page: '2'}, options);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        `${apiUrl}/requests?page=2`,
        options
      );
    });

    it('show() sends GET', async () => {
      await service.show(['settings', 'summary']);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        `${apiUrl}/settings/summary`,
        undefined
      );
    });

    it('create() sends POST with the body', async () => {
      await service.create(['settings'], {a: 1}, options);
      expect(mockedAxios.post).toHaveBeenCalledWith(
        `${apiUrl}/settings`,
        {a: 1},
        options
      );
    });

    it('create() defaults the body to an empty object', async () => {
      await service.create(['settings']);
      expect(mockedAxios.post).toHaveBeenCalledWith(
        `${apiUrl}/settings`,
        {},
        undefined
      );
    });

    it('update() sends PUT with the body', async () => {
      await service.update(['settings'], {a: 1}, options);
      expect(mockedAxios.put).toHaveBeenCalledWith(
        `${apiUrl}/settings`,
        {a: 1},
        options
      );
    });

    it('update() defaults the body to an empty object', async () => {
      await service.update(['settings']);
      expect(mockedAxios.put).toHaveBeenCalledWith(
        `${apiUrl}/settings`,
        {},
        undefined
      );
    });

    it('destroy() sends DELETE with query params', async () => {
      await service.destroy(['requests', 5], {force: 'true'}, options);
      expect(mockedAxios.delete).toHaveBeenCalledWith(
        `${apiUrl}/requests/5?force=true`,
        options
      );
    });
  });

  describe('mergeQueryParams()', () => {
    it('returns the url unchanged when there are no params', () => {
      expect(service.mergeQueryParams('http://x/y', {})).toBe('http://x/y');
    });

    it('appends url-encoded params', () => {
      expect(
        service.mergeQueryParams('http://x/y', {q: 'a b', 'k&': '=v'})
      ).toBe('http://x/y?q=a%20b&k%26=%3Dv');
    });
  });
});

describe('SettingsResource', () => {
  const apiUrl = 'http://localhost:4200';
  const resource = new SettingsResource(new HttpService(apiUrl));

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('show() GETs /settings', async () => {
    await resource.show({a: '1'});
    expect(mockedAxios.get).toHaveBeenCalledWith(
      `${apiUrl}/settings?a=1`,
      undefined
    );
  });

  it('summary() GETs /settings/summary', async () => {
    await resource.summary();
    expect(mockedAxios.get).toHaveBeenCalledWith(
      `${apiUrl}/settings/summary`,
      undefined
    );
  });

  it('policies() GETs /settings/policies', async () => {
    await resource.policies();
    expect(mockedAxios.get).toHaveBeenCalledWith(
      `${apiUrl}/settings/policies`,
      undefined
    );
  });

  it('create() POSTs to /settings', async () => {
    await resource.create({a: 1});
    expect(mockedAxios.post).toHaveBeenCalledWith(
      `${apiUrl}/settings`,
      {a: 1},
      undefined
    );
  });

  it('update() PUTs to /settings', async () => {
    await resource.update({a: 1});
    expect(mockedAxios.put).toHaveBeenCalledWith(
      `${apiUrl}/settings`,
      {a: 1},
      undefined
    );
  });
});
