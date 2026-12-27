import {SettingsResource} from '@core/http';

import Scenario from './scenario';

export default class Settings {
  resource: SettingsResource;

  constructor(resource: SettingsResource) {
    this.resource = resource;
  }

  dump() {
    return this.resource.show();
  }

  get scenario() {
    return new Scenario(this.resource);
  }

  summary() {
    return this.resource.summary();
  }
}
