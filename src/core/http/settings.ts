import {AgentSettingsResponse} from '../../models/settings/types/settings-response';
import HttpService from './http.service';
import {QueryParams} from './types';

export default class SettingsResource {
  SETTINGS_ENDPOINT = '/settings';

  httpService: HttpService;

  constructor(httpService: HttpService) {
    this.httpService = httpService;
  }

  summary(queryParams = {}) {
    return this.httpService.show(
      [this.SETTINGS_ENDPOINT, 'summary'],
      queryParams
    );
  }

  policies() {
    return this.httpService.show([this.SETTINGS_ENDPOINT, 'policies']);
  }

  show(queryParams?: QueryParams) {
    return this.httpService.show<AgentSettingsResponse>(
      [this.SETTINGS_ENDPOINT],
      queryParams
    );
  }

  create(body: any) {
    return this.httpService.create([this.SETTINGS_ENDPOINT], body);
  }

  update(body: any) {
    return this.httpService.update<AgentSettingsResponse>(
      [this.SETTINGS_ENDPOINT],
      body
    );
  }
}
