import {describe, expect, it, jest} from '@jest/globals';

import {SettingsResource} from '@core/http';
import {Scenario} from '@models/settings';

const encodeKey = (id: number) => btoa(JSON.stringify({i: id}));

describe('Scenario', () => {
  function buildResource(projectKey: string) {
    const response = {
      data: {
        cli: {features: {}},
        proxy: {
          data: {},
          filter: {},
          intercept: {project_key: projectKey},
          match: {},
          rewrite: {},
          url: '',
        },
        remote: {},
        ui: {},
      },
    };

    return {
      show: jest.fn(() => Promise.resolve(response)),
      update: jest.fn((body: any) => Promise.resolve({data: body})),
    } as unknown as SettingsResource & {show: jest.Mock; update: jest.Mock};
  }

  it('fetches the settings and updates it with the scenario key', async () => {
    const resource = buildResource(encodeKey(3));
    const scenarioKey = encodeKey(11);

    await new Scenario(resource).set(scenarioKey);

    expect(resource.show).toHaveBeenCalledTimes(1);
    expect(resource.update).toHaveBeenCalledTimes(1);

    const body = resource.update.mock.calls[0][0] as any;
    expect(Object.keys(body).sort()).toEqual(['cli', 'proxy', 'remote', 'ui']);
    expect(body.proxy.data[3]).toEqual({scenario_key: scenarioKey});
  });

  it('returns the update response', async () => {
    const resource = buildResource(encodeKey(3));
    const result = await new Scenario(resource).set(encodeKey(11));

    expect(result).toEqual({
      data: expect.objectContaining({proxy: expect.any(Object)}),
    });
  });

  it('updates without a scenario when the project key is missing', async () => {
    const resource = buildResource('');

    await new Scenario(resource).set(encodeKey(11));

    const body = resource.update.mock.calls[0][0] as any;
    expect(body.proxy.data).toEqual({});
  });
});
