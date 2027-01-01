import { createHash, createHmac, randomBytes } from 'node:crypto';

// baseUrl 含应用挂载路径，path 为 /meta 或 /users?email=... 等相对地址。
export function appCenterRequest(
  baseUrl: string,
  secret: string,
  path: string,
  method = 'GET',
  data?: unknown,
) {
  const root = new URL(baseUrl);
  const prefix = root.pathname.replace(/\/$/u, '');
  const url = new URL(root.origin + prefix + '/api/appcenter' + path);
  const target = url.pathname.slice(prefix.length) + url.search;
  if (!target.startsWith('/api/appcenter/'))
    throw new Error('Invalid App Center path');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString('hex');
  const body = JSON.stringify(data);
  const digest = createHash('sha256')
    .update(body ?? '')
    .digest('hex');
  const message = [method.toUpperCase(), target, timestamp, nonce, digest].join(
    '\n',
  );
  const signature = createHmac('sha256', secret).update(message).digest('hex');
  return new Request(url, {
    method: method.toUpperCase(),
    body,
    redirect: 'error',
    credentials: 'omit',
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      'X-AppCenter-Timestamp': timestamp,
      'X-AppCenter-Nonce': nonce,
      'X-AppCenter-Signature': signature,
    },
  });
}
