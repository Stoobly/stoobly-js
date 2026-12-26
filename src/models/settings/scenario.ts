import {SettingsResource} from '@core/http';
import {AgentSettings} from './services/agent-settings';

export default class Scenario {
  resource: SettingsResource;

  constructor(resource: SettingsResource) {
    this.resource = resource;
  }

  async set(key: string) {
    const response = await this.resource.show();

    const agentSettings = new AgentSettings(response.data);

    agentSettings.setScenario(key);

    return this.resource.update(agentSettings.toHash());
  }
}
