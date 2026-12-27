import {describe, expect, it, beforeEach} from '@jest/globals';

import {AgentSettingsResponse} from '../../types/settings-response';
import {AgentSettings} from '../agent-settings';

const encodeKey = (id: number) => btoa(JSON.stringify({i: id}));

function buildResponse(projectKey = ''): AgentSettingsResponse {
  return {
    cli: {features: {dev_tools: false, exec: false, remote: false}},
    proxy: {
      data: {},
      filter: {},
      intercept: {project_key: projectKey} as any,
      match: {},
      rewrite: {},
      url: 'http://localhost:8080',
    },
    remote: {api_key: '', api_url: ''} as any,
    ui: {} as any,
  };
}

describe('AgentSettings', () => {
  const projectId = 7;
  const projectKey = encodeKey(projectId);
  const scenarioKey = encodeKey(42);

  let settings: AgentSettings;

  beforeEach(() => {
    settings = new AgentSettings(buildResponse(projectKey));
  });

  describe('remote settings', () => {
    it('sets the api key', () => {
      settings.setApiKey('secret');
      expect(settings.remote.api_key).toBe('secret');
    });

    it('sets the api url', () => {
      settings.setApiUrl('https://api.stoobly.com');
      expect(settings.remote.api_url).toBe('https://api.stoobly.com');
    });
  });

  describe('project', () => {
    it('decodes the project id from the project key', () => {
      expect(settings.getProjectId()).toBe(projectId);
    });

    it('returns undefined when there is no project key', () => {
      settings = new AgentSettings(buildResponse(''));
      expect(settings.getProjectId()).toBeUndefined();
    });

    it('returns undefined when the project key cannot be decoded', () => {
      settings = new AgentSettings(buildResponse('not-base64-json!'));
      expect(settings.getProjectId()).toBeUndefined();
    });

    it('trims the project key when setting it', () => {
      settings.setProject(`  ${encodeKey(9)}  `);
      expect(settings.proxy.intercept.project_key).toBe(encodeKey(9));
      expect(settings.getProjectId()).toBe(9);
    });
  });

  describe('scenario', () => {
    it('returns undefined when no scenario is set', () => {
      expect(settings.getScenario()).toBeUndefined();
      expect(settings.getScenarioId()).toBeUndefined();
    });

    it('sets and trims the scenario key for the current project', () => {
      settings.setScenario(` ${scenarioKey} `);

      expect(settings.proxy.data[projectId]).toEqual({
        scenario_key: scenarioKey,
      });
      expect(settings.getScenario()).toBe(scenarioKey);
      expect(settings.getScenarioId()).toBe(42);
    });

    it('preserves existing data rules when setting the scenario', () => {
      settings.setProxyDataRules(projectId, {mock_policy: 'all' as any});
      settings.setScenario(scenarioKey);

      expect(settings.proxy.data[projectId]).toEqual({
        mock_policy: 'all',
        scenario_key: scenarioKey,
      });
    });

    it('does nothing when there is no project', () => {
      settings = new AgentSettings(buildResponse(''));
      settings.setScenario(scenarioKey);

      expect(settings.proxy.data).toEqual({});
      expect(settings.getScenario()).toBeUndefined();
    });

    it('returns undefined for an empty scenario key', () => {
      settings.setProxyDataRules(projectId, {scenario_key: ''});
      expect(settings.getScenario()).toBeUndefined();
    });

    it('returns undefined scenario id when the scenario key cannot be decoded', () => {
      settings.setScenario('garbage');
      expect(settings.getScenarioId()).toBeUndefined();
    });

    it('removes the scenario by blanking the key', () => {
      settings.setScenario(scenarioKey);
      settings.removeScenario();

      expect(settings.proxy.data[projectId].scenario_key).toBe('');
      expect(settings.getScenario()).toBeUndefined();
    });

    it('removeScenario() persists an empty key when the project has no data rules yet', () => {
      settings.removeScenario();
      expect(settings.proxy.data[projectId]).toEqual({scenario_key: ''});
    });

    it('removeScenario() does nothing when there is no project', () => {
      settings = new AgentSettings(buildResponse(''));
      expect(() => settings.removeScenario()).not.toThrow();
    });
  });

  describe('proxy rules', () => {
    it('merges data rules', () => {
      settings.setProxyDataRules(projectId, {mock_policy: 'all' as any});
      settings.setProxyDataRules(projectId, {record_policy: 'all' as any});

      expect(settings.getProxyDataRules(projectId)).toEqual({
        mock_policy: 'all',
        record_policy: 'all',
      });
    });

    it('returns an empty object for unknown data rules', () => {
      expect(settings.getProxyDataRules(99)).toEqual({});
    });

    it('sets and gets filter rules', () => {
      const rules = [
        {action: 'exclude', methods: ['GET'], modes: ['mock'], pattern: '.*'},
      ] as any;
      expect(settings.setProxyFilterRules(projectId, rules)).toBe(rules);
      expect(settings.getProxyFilterRules(projectId)).toBe(rules);
    });

    it('sets and gets match rules', () => {
      const rules = [
        {
          components: ['Header'],
          methods: ['GET'],
          modes: ['mock'],
          pattern: '.*',
        },
      ] as any;
      expect(settings.setProxyMatchRules(projectId, rules)).toBe(rules);
      expect(settings.getProxyMatchRules(projectId)).toBe(rules);
    });

    it('sets and gets rewrite rules', () => {
      const rules = [
        {methods: ['GET'], pattern: '.*', parameter_rules: []},
      ] as any;
      expect(settings.setProxyRewriteRules(projectId, rules)).toBe(rules);
      expect(settings.getProxyRewriteRules(projectId)).toBe(rules);
    });
  });

  describe('toHash()', () => {
    it('returns cli, proxy, remote and ui', () => {
      const response = buildResponse(projectKey);
      settings = new AgentSettings(response);

      expect(settings.toHash()).toEqual({
        cli: response.cli,
        proxy: response.proxy,
        remote: response.remote,
        ui: response.ui,
      });
    });

    it('reflects changes made through setters', () => {
      settings.setScenario(scenarioKey);
      expect(settings.toHash().proxy.data[projectId].scenario_key).toBe(
        scenarioKey
      );
    });
  });
});
