/**
 * @jest-environment node
 *
 * Sends real HTTP requests through the fetch interceptor to a local echo
 * server, so these tests check the headers that actually go over the wire.
 */
import * as http from 'http';
import {AddressInfo} from 'net';

import {
  OVERWRITE_ID,
  RECORD_ORDER,
  SCENARIO_KEY,
} from '@constants/custom_headers';
import {RecordOrder} from '@constants/intercept';
import {Interceptor} from '@core/interceptor';

const fetchMock = require('jest-fetch-mock');

describe('Interceptor fetch preserves app headers', () => {
  const originalWindow = (globalThis as any).window;
  const originalFetch = Interceptor.originalFetch;

  let server: http.Server;
  let baseUrl: string;
  let interceptor: Interceptor;

  const echo = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await fetch(input, init);
    return (await res.json()) as Record<string, string>;
  };

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(req.headers));
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // Use a real HTTP fetch instead of the global jest-fetch-mock.
    fetchMock.disableMocks();
    (globalThis as any).window = globalThis;
    Interceptor.originalFetch = globalThis.fetch.bind(globalThis);
  });

  afterAll(async () => {
    Interceptor.originalFetch = originalFetch;
    (globalThis as any).window = originalWindow;
    fetchMock.enableMocks();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    interceptor = new Interceptor({
      urls: [new RegExp(`^${baseUrl}`)],
      scenarioKey: 'k',
    });
    interceptor.enable();
  });

  afterEach(() => {
    interceptor.disable();
  });

  const scenarioKey = SCENARIO_KEY.toLowerCase();

  test('keeps plain-object headers', async () => {
    const headers = await echo(`${baseUrl}/a`, {
      headers: {Authorization: 'Bearer t'},
    });

    expect(headers.authorization).toBe('Bearer t');
    expect(headers[scenarioKey]).toBe('k');
  });

  test('keeps headers set on a Request object', async () => {
    const request = new Request(`${baseUrl}/a`, {
      headers: {Authorization: 'Bearer t'},
    });
    const headers = await echo(request);

    expect(headers.authorization).toBe('Bearer t');
    expect(headers[scenarioKey]).toBe('k');
  });

  test('keeps headers passed as a Headers instance', async () => {
    const headers = await echo(`${baseUrl}/a`, {
      headers: new Headers({Authorization: 'Bearer t'}),
    });

    expect(headers.authorization).toBe('Bearer t');
    expect(headers[scenarioKey]).toBe('k');
  });

  test('keeps headers passed as an array of tuples', async () => {
    const headers = await echo(`${baseUrl}/a`, {
      headers: [['Authorization', 'Bearer t']],
    });

    expect(headers.authorization).toBe('Bearer t');
    expect(headers['0']).toBeUndefined();
    expect(headers[scenarioKey]).toBe('k');
  });

  test('joins repeated array headers like native fetch', async () => {
    const headers = await echo(`${baseUrl}/a`, {
      headers: [
        ['Accept', 'a'],
        ['Accept', 'b'],
      ],
    });

    expect(headers.accept).toBe('a, b');
  });

  test('sends app overwrite headers in any case only once per URL', async () => {
    const appHeaders = () =>
      new Headers({
        [RECORD_ORDER.toLowerCase()]: RecordOrder.Overwrite,
        [OVERWRITE_ID.toLowerCase()]: 'stale-id',
      });

    const first = await echo(`${baseUrl}/a`, {headers: appHeaders()});
    const second = await echo(`${baseUrl}/a`, {headers: appHeaders()});

    expect(first[RECORD_ORDER.toLowerCase()]).toBe(RecordOrder.Overwrite);
    expect(second[RECORD_ORDER.toLowerCase()]).toBeUndefined();
    expect(second[OVERWRITE_ID.toLowerCase()]).toBeUndefined();
  });

  test('init.headers replace Request headers, as with native fetch', async () => {
    const request = new Request(`${baseUrl}/a`, {
      headers: {Authorization: 'Bearer t'},
    });
    const headers = await echo(request, {headers: {'X-Custom': '1'}});

    expect(headers['x-custom']).toBe('1');
    expect(headers.authorization).toBeUndefined();
    expect(headers[scenarioKey]).toBe('k');
  });

  test('Stoobly headers override app headers regardless of case', async () => {
    const headers = await echo(`${baseUrl}/a`, {
      headers: new Headers({[scenarioKey]: 'app-value'}),
    });

    expect(headers[scenarioKey]).toBe('k');
  });

  test('leaves non-intercepted requests untouched', async () => {
    interceptor.disable();
    interceptor = new Interceptor({
      urls: ['https://other.example'],
      scenarioKey: 'k',
    });
    interceptor.enable();

    const request = new Request(`${baseUrl}/a`, {
      headers: {Authorization: 'Bearer t'},
    });
    const headers = await echo(request);

    expect(headers.authorization).toBe('Bearer t');
    expect(headers[scenarioKey]).toBeUndefined();
  });
});
