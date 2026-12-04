import {describe, expect, it, beforeEach} from '@jest/globals';

import {AgentConfigResponse} from '../../types/config-response';
import {AgentConfig} from '../agent-config';

const encodeKey = (id: number) => btoa(JSON.stringify({i: id}));

function buildResponse(projectKey = ''): AgentConfigResponse {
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

describe('AgentConfig', () => {
  const projectId = 7;
  const projectKey = encodeKey(projectId);
  const scenarioKey = encodeKey(42);

  let config: AgentConfig;

  beforeEach(() => {
    config = new AgentConfig(buildResponse(projectKey));
  });

  describe('remote settings', () => {
    it('sets the api key', () => {
      config.setApiKey('secret');
      expect(config.remote.api_key).toBe('secret');
    });

    it('sets the api url', () => {
      config.setApiUrl('https://api.stoobly.com');
      expect(config.remote.api_url).toBe('https://api.stoobly.com');
    });
  });

  describe('project', () => {
    it('decodes the project id from the project key', () => {
      expect(config.getProjectId()).toBe(projectId);
    });

    it('returns undefined when there is no project key', () => {
      config = new AgentConfig(buildResponse(''));
      expect(config.getProjectId()).toBeUndefined();
    });

    it('returns undefined when the project key cannot be decoded', () => {
      config = new AgentConfig(buildResponse('not-base64-json!'));
      expect(config.getProjectId()).toBeUndefined();
    });

    it('trims the project key when setting it', () => {
      config.setProject(`  ${encodeKey(9)}  `);
      expect(config.proxy.intercept.project_key).toBe(encodeKey(9));
      expect(config.getProjectId()).toBe(9);
    });
  });

  describe('scenario', () => {
    it('returns undefined when no scenario is set', () => {
      expect(config.getScenario()).toBeUndefined();
      expect(config.getScenarioId()).toBeUndefined();
    });

    it('sets and trims the scenario key for the current project', () => {
      config.setScenario(` ${scenarioKey} `);

      expect(config.proxy.data[projectId]).toEqual({scenario_key: scenarioKey});
      expect(config.getScenario()).toBe(scenarioKey);
      expect(config.getScenarioId()).toBe(42);
    });

    it('preserves existing data rules when setting the scenario', () => {
      config.setProxyDataRules(projectId, {mock_policy: 'all' as any});
      config.setScenario(scenarioKey);

      expect(config.proxy.data[projectId]).toEqual({
        mock_policy: 'all',
        scenario_key: scenarioKey,
      });
    });

    it('does nothing when there is no project', () => {
      config = new AgentConfig(buildResponse(''));
      config.setScenario(scenarioKey);

      expect(config.proxy.data).toEqual({});
      expect(config.getScenario()).toBeUndefined();
    });

    it('returns undefined for an empty scenario key', () => {
      config.setProxyDataRules(projectId, {scenario_key: ''});
      expect(config.getScenario()).toBeUndefined();
    });

    it('returns undefined scenario id when the scenario key cannot be decoded', () => {
      config.setScenario('garbage');
      expect(config.getScenarioId()).toBeUndefined();
    });

    it('removes the scenario by blanking the key', () => {
      config.setScenario(scenarioKey);
      config.removeScenario();

      expect(config.proxy.data[projectId].scenario_key).toBe('');
      expect(config.getScenario()).toBeUndefined();
    });

    it('removeScenario() persists an empty key when the project has no data rules yet', () => {
      config.removeScenario();
      expect(config.proxy.data[projectId]).toEqual({scenario_key: ''});
    });

    it('removeScenario() does nothing when there is no project', () => {
      config = new AgentConfig(buildResponse(''));
      expect(() => config.removeScenario()).not.toThrow();
    });
  });

  describe('proxy rules', () => {
    it('merges data rules', () => {
      config.setProxyDataRules(projectId, {mock_policy: 'all' as any});
      config.setProxyDataRules(projectId, {record_policy: 'all' as any});

      expect(config.getProxyDataRules(projectId)).toEqual({
        mock_policy: 'all',
        record_policy: 'all',
      });
    });

    it('returns an empty object for unknown data rules', () => {
      expect(config.getProxyDataRules(99)).toEqual({});
    });

    it('sets and gets filter rules', () => {
      const rules = [
        {action: 'exclude', methods: ['GET'], modes: ['mock'], pattern: '.*'},
      ] as any;
      expect(config.setProxyFilterRules(projectId, rules)).toBe(rules);
      expect(config.getProxyFilterRules(projectId)).toBe(rules);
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
      expect(config.setProxyMatchRules(projectId, rules)).toBe(rules);
      expect(config.getProxyMatchRules(projectId)).toBe(rules);
    });

    it('sets and gets rewrite rules', () => {
      const rules = [
        {methods: ['GET'], pattern: '.*', parameter_rules: []},
      ] as any;
      expect(config.setProxyRewriteRules(projectId, rules)).toBe(rules);
      expect(config.getProxyRewriteRules(projectId)).toBe(rules);
    });
  });

  describe('toHash()', () => {
    it('returns cli, proxy, remote and ui', () => {
      const response = buildResponse(projectKey);
      config = new AgentConfig(response);

      expect(config.toHash()).toEqual({
        cli: response.cli,
        proxy: response.proxy,
        remote: response.remote,
        ui: response.ui,
      });
    });

    it('reflects changes made through setters', () => {
      config.setScenario(scenarioKey);
      expect(config.toHash().proxy.data[projectId].scenario_key).toBe(
        scenarioKey
      );
    });
  });
});
