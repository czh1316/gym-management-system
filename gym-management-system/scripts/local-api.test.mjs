import assert from 'node:assert/strict';
import test from 'node:test';
import { localApiOrigin } from './local-api.mjs';

test('保留本机测试服务的协议和端口，兼容结尾斜杠', () => {
  assert.equal(localApiOrigin(), 'http://localhost:8081');
  assert.equal(localApiOrigin('http://127.0.0.1:3300/'), 'http://127.0.0.1:3300');
  assert.equal(localApiOrigin('https://[::1]:8443'), 'https://[::1]:8443');
});

test('只接受本机 API 根地址', () => {
  for (const value of [
    'https://example.org', 'ftp://localhost', 'http://localhost:0',
    'http://localhost/demo', 'http://localhost/?debug=1', 'http://localhost/#top',
  ]) {
    assert.throws(() => localApiOrigin(value), /本机 API 根地址/);
  }
});
