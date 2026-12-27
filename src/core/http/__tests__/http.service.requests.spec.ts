/**
 * @jest-environment node
 */
// Sends real axios requests to a local server; http.service.spec.ts mocks axios.
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from '@jest/globals';
import axios from 'axios';
import {createServer, IncomingHttpHeaders, Server} from 'http';
import {AddressInfo} from 'net';

import {HttpService} from '@core/http';

type ReceivedRequest = {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
  body: string;
};

describe('HttpService with real requests', () => {
  let server: Server;
  let service: HttpService;
  let received: ReceivedRequest[];
  const originalProxy = axios.defaults.proxy;

  beforeAll(async () => {
    // Keep HTTP_PROXY from the environment out of requests to the local server.
    axios.defaults.proxy = false;

    server = createServer((req, res) => {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        const {method, url, headers} = req;
        received.push({method, url, headers, body});

        // Never respond, so the client times out.
        if (url === '/slow') return;

        const status = url === '/error' ? 500 : 200;
        res.writeHead(status, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({status}));
      });
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    const {port} = server.address() as AddressInfo;
    service = new HttpService(`http://127.0.0.1:${port}`);
  });

  beforeEach(() => {
    received = [];
  });

  afterAll(async () => {
    axios.defaults.proxy = originalProxy;
    // Only here: axios reuses connections between tests on Node 20+.
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it('index() sends GET with query params and parses the JSON response', async () => {
    const response = await service.index(['requests'], {page: '2', size: '10'});

    expect(response.status).toBe(200);
    expect(response.data).toEqual({status: 200});
    expect(received).toMatchObject([
      {method: 'GET', url: '/requests?page=2&size=10', body: ''},
    ]);
  });

  it('create() sends POST with a JSON body', async () => {
    await service.create(['settings'], {name: 'a', nested: {count: 1}});

    expect(received).toMatchObject([{method: 'POST', url: '/settings'}]);
    expect(received[0].headers['content-type']).toContain('application/json');
    expect(JSON.parse(received[0].body)).toEqual({
      name: 'a',
      nested: {count: 1},
    });
  });

  it('update() sends PUT with a JSON body', async () => {
    await service.update(['settings', 1], {name: 'b'});

    expect(received).toMatchObject([{method: 'PUT', url: '/settings/1'}]);
    expect(received[0].headers['content-type']).toContain('application/json');
    expect(JSON.parse(received[0].body)).toEqual({name: 'b'});
  });

  it('destroy() sends DELETE with query params', async () => {
    await service.destroy(['requests', 5], {force: 'true'});

    expect(received).toMatchObject([
      {method: 'DELETE', url: '/requests/5?force=true', body: ''},
    ]);
  });

  it('sends custom headers', async () => {
    const options = {headers: {'X-Custom-Header': 'value'}};

    await service.show(['settings'], undefined, options);
    await service.create(['settings'], {}, options);

    expect(received.map(({headers}) => headers['x-custom-header'])).toEqual([
      'value',
      'value',
    ]);
  });

  it('rejects with the response on a 500', async () => {
    await expect(service.show(['error'])).rejects.toMatchObject({
      response: {status: 500, data: {status: 500}},
    });
  });

  it('rejects when the request times out', async () => {
    await expect(
      service.show(['slow'], undefined, {timeout: 100})
    ).rejects.toMatchObject({code: 'ECONNABORTED'});
    expect(received).toMatchObject([{url: '/slow'}]);
  });
});
