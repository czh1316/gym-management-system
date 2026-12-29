// 这些脚本会登录演示账号并写入测试数据，只允许连接本机服务。
const loopbackHosts = ['localhost', '127.0.0.1', '[::1]'];

export function localApiOrigin(value = 'http://localhost:8081') {
  const input = new URL(value);
  const host = loopbackHosts.find((name) => name === input.hostname);
  if (!host || !['http:', 'https:'].includes(input.protocol) || input.username || input.password ||
      input.pathname !== '/' || input.search || input.hash || input.port === '0') {
    throw new Error('请使用本机 API 根地址，例如 http://127.0.0.1:8081');
  }

  // 仅从固定主机和 URL 已校验的端口重建地址，不直接使用传入的字符串。
  const protocol = input.protocol === 'https:' ? 'https:' : 'http:';
  const port = input.port ? ':' + Number(input.port) : '';
  return protocol + '//' + host + port;
}
