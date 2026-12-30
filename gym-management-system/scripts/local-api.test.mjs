import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createLocalApiFetch, localApiOrigin } from './local-api.mjs';

test('支持默认地址、本机 IPv4 和 IPv6 以及自定义端口', () => {
  assert.equal(localApiOrigin(), 'http://localhost:8081');
  assert.equal(localApiOrigin('http://127.0.0.1:3300/'), 'http://127.0.0.1:3300');
  assert.equal(localApiOrigin('https://[::1]:8443'), 'https://[::1]:8443');
  assert.equal(localApiOrigin('https://LOCALHOST:443/'), 'https://localhost');
});

test('启动前拒绝外部主机、用户凭据、非法端口和非根地址', () => {
  for (const value of [
    'https://example.org', 'http://localhost.example.org', 'http://localhost@example.org',
    'http://user:pass@localhost', 'ftp://localhost', 'http://localhost:0', 'http://localhost:65536',
    'http://localhost/demo', 'http://localhost/?debug=1', 'http://localhost/#top',
  ]) {
    assert.throws(() => createLocalApiFetch(value), /本机 API 根地址/);
  }
});

test('请求路径不能更换目标或离开 /api/ 目录', () => {
  const request = createLocalApiFetch();
  for (const path of ['https://example.org/api/', '//example.org/api/', '/api/../outside', '/api/%2e%2e/outside']) {
    assert.throws(() => request(path), /只允许请求本机/);
  }
});

test('本机服务返回重定向时不发送第二次请求', async t => {
  const paths = [];
  const server = createServer((req, res) => {
    paths.push(req.url);
    if (req.url === '/api/start') res.writeHead(307, { Location: '/api/next' });
    res.end();
  });
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const request = createLocalApiFetch('http://127.0.0.1:' + server.address().port);
  await assert.rejects(request('/api/start', { redirect: 'follow' }), TypeError);
  assert.deepEqual(paths, ['/api/start']);
});
