// 验收脚本会发送演示账号和会话 Cookie，只允许连接本机的 API。
const hosts = ['localhost', '127.0.0.1', '[::1]'];

export function localApiOrigin(value = 'http://localhost:8081') {
  const [, scheme, hostname, digits] = /^(https?):\/\/([\w.]+|\[::1\])(?::(\d{1,5}))?\/?$/.exec(value.toLowerCase()) ?? [];
  const host = hosts.find(name => name === hostname);
  const port = Number(digits);
  if (!host || (digits && (port < 1 || port > 65535))) {
    throw new Error('请使用本机 API 根地址，例如 http://127.0.0.1:8081');
  }
  const protocol = scheme === 'https' ? 'https:' : 'http:';
  return new URL(protocol + '//' + host + (port ? ':' + port : '')).origin;
}

export function createLocalApiFetch(base) {
  const origin = localApiOrigin(base);
  return (path, options) => {
    const url = new URL(path, origin);
    if (!path.startsWith('/api/') || url.origin !== origin || !url.pathname.startsWith('/api/')) {
      throw new Error('只允许请求本机 /api/ 路径');
    }
    return fetch(url, { ...options, redirect: 'error' });
  };
}
