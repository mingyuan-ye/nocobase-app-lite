import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { cachingToken } from '@nocobase/app-server/caching';
import type { Application } from '@nocobase/app-server/application';
import { getClientAddress } from '@nocobase/app-server/router';
import {
  databaseManagerToken,
  isUniqueConstraintViolation,
} from '@nocobase/db';
import type { Context } from 'hono';

export function allowedAddress(address: string | undefined, entries: string[]) {
  if (!entries.length) return true;
  if (!address || !isIP(address)) return false;
  const list = new BlockList();
  for (const entry of entries) {
    const [ip, bits, ...extra] = entry.trim().split('/');
    if (!isIP(ip) || extra.length) return false;
    const family = isIP(ip) === 4 ? 'ipv4' : 'ipv6';
    if (bits === undefined) list.addAddress(ip, family);
    else {
      if (
        !/^\d{1,3}$/u.test(bits) ||
        Number(bits) > (family === 'ipv4' ? 32 : 128)
      )
        return false;
      list.addSubnet(ip, Number(bits), family);
    }
  }
  return list.check(address, isIP(address) === 4 ? 'ipv4' : 'ipv6');
}

async function claim(app: Application, nonce: string) {
  const digest = createHash('sha256').update(nonce).digest('hex');
  const counter = app.container
    .resolve(cachingToken)
    .getCounter({ namespace: 'appcenter.nonces' });
  const ttl = 600_000;
  if ((await counter.increment(digest, 1, ttl)) !== 1) return false;
  // 独立提交，业务回滚不能让已经验签的请求重新生效。
  const db = app.container.resolve(databaseManagerToken).connection();
  try {
    await db.transaction(async ({ query }) => {
      const now = Date.now();
      await query
        .deleteFrom('appCenterNonces')
        .where('expiresAt', '<=', new Date(now))
        .execute();
      await query
        .insertInto('appCenterNonces')
        .values({ digest, expiresAt: new Date(now + ttl) })
        .execute();
    });
    return true;
  } catch (error) {
    if (isUniqueConstraintViolation(error)) return false;
    throw error;
  }
}

export async function verify(app: Application, c: Context, secret: string) {
  if (
    !allowedAddress(
      getClientAddress(c),
      app.config.get<string[]>('appcenter.allowedIps') ?? [],
    )
  )
    return 403;
  const timestamp = c.req.header('X-AppCenter-Timestamp') ?? '';
  const nonce = c.req.header('X-AppCenter-Nonce') ?? '';
  const signature = c.req.header('X-AppCenter-Signature') ?? '';
  if (
    !/^\d{10}$/u.test(timestamp) ||
    Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300 ||
    !/^[\x21-\x7e]{16,64}$/u.test(nonce) ||
    !/^[a-f\d]{64}$/iu.test(signature)
  )
    return 401;
  // 路由调度已去掉挂载路径。保留查询参数的顺序、转义方式和请求体原始字节。
  const url = new URL(c.req.url);
  const path = url.pathname + url.search;
  if (!path.startsWith('/api/appcenter/')) return 401;
  const body = createHash('sha256')
    .update(new Uint8Array(await c.req.arrayBuffer()))
    .digest('hex');
  const message = [c.req.raw.method, path, timestamp, nonce, body].join('\n');
  const expected = createHmac('sha256', secret).update(message).digest();
  if (
    !timingSafeEqual(expected, Buffer.from(signature, 'hex')) ||
    Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300 ||
    !(await claim(app, nonce))
  )
    return 401;
  return 200;
}
