import type { Application } from '@nocobase/app-server/application';
import { cachingToken } from '@nocobase/app-server/caching';
import { loggingToken } from '@nocobase/app-server/logging';
import {
  ApiError,
  apiErrorResponses,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { record } from './audit.js';
import { changeAccess } from './grants.js';
import {
  auditQuery,
  listAudit,
  listRoles,
  listUsers,
  meta,
  usersQuery,
} from './read.js';
import { verify } from './signature.js';
import { connectorSettings } from './status.js';

function describe(operationId: string, summary: string, response: z.ZodType) {
  return describeRoute({
    tags: ['App Center'],
    operationId,
    summary,
    security: [],
    description:
      'Requires X-AppCenter-Timestamp, X-AppCenter-Nonce and X-AppCenter-Signature. Browser sessions are ignored.',
    'x-agent-read-opt-out': 'Server-to-server HMAC only.',
    responses: { 200: dataResponse(response), ...apiErrorResponses },
  });
}
const object = z.record(z.string(), z.unknown());
const email = apiValidator('param', z.object({ email: z.string() }));
export const connectorRoutes = defineApiRoutes<Application>(async (app) => {
  const router = new Hono();
  const { enabled, secret } = connectorSettings(app);
  if (!enabled) return router;
  const db = app.container.resolve(databaseManagerToken).connection();
  const denials = app.container
    .resolve(cachingToken)
    .getCounter({ namespace: 'appcenter.denials' });
  const signed: MiddlewareHandler = async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const status = await verify(app, c, secret);
    if (status !== 200) {
      app.container
        .resolve(loggingToken)
        .getLogger('appcenter')
        .warn({ status }, 'App Center request denied');
      // 固定窗口按状态码计数。来源、路径和 nonce 均不能增加写入额度。
      const minute = Math.floor(Date.now() / 60_000);
      if ((await denials.increment(`${status}:${minute}`, 1, 60_000)) <= 5)
        await record(db, { actor: 'appcenter', action: 'denied', status });
      throw new ApiError({
        status: status === 403 ? 'PERMISSION_DENIED' : 'UNAUTHENTICATED',
        domain: 'appcenter',
        reason: 'ACCESS_DENIED',
        message: 'Access denied.',
      });
    }
    await next();
    // 权限变更的成功记录由写事务提交。失败和读取另记，以便跨进程显示最近调用结果。
    if (c.req.method === 'GET' || !c.res.ok) {
      await record(db, {
        actor: 'appcenter',
        action: c.res.ok ? 'read' : 'failed',
        status: c.res.status,
      });
    }
  };
  const write = async (
    c: Context,
    action: Parameters<typeof changeAccess>[2],
    body?: unknown,
  ) => {
    const data = await db.transaction((tx) =>
      changeAccess(app, tx, action, c.req.param('email')!, body),
    );
    return c.json({ data });
  };
  router.get(
    '/appcenter/meta',
    signed,
    describe('appCenterMeta', 'Read deployment metadata', object),
    async (c) => c.json({ data: await meta(app, db, c.req.url) }),
  );
  router.get(
    '/appcenter/roles',
    signed,
    describe('appCenterRoles', 'List application roles', z.array(object)),
    async (c) => c.json({ data: await listRoles(app, db, c.req.url) }),
  );
  router.get(
    '/appcenter/users',
    signed,
    describe(
      'appCenterUsers',
      'List people and invitations',
      z.object({ users: z.array(object), invitations: z.array(object) }),
    ),
    apiValidator('query', usersQuery),
    async (c) => c.json({ data: await listUsers(db, c.req.valid('query')) }),
  );
  router.get(
    '/appcenter/audit',
    signed,
    describe('appCenterAudit', 'Read permission changes', z.array(object)),
    apiValidator('query', auditQuery),
    async (c) => c.json({ data: await listAudit(db, c.req.valid('query')) }),
  );
  router.put(
    '/appcenter/grants/:email',
    signed,
    describe('appCenterGrant', 'Replace roles or invite by email', object),
    email,
    apiValidator(
      'json',
      z.strictObject({
        roles: z.array(z.string()),
        expiresAt: z.string().nullable().optional(),
      }),
    ),
    (c) => write(c, 'grant', c.req.valid('json')),
  );
  router.delete(
    '/appcenter/grants/:email',
    signed,
    describe('appCenterRevoke', 'Revoke access and sessions', object),
    email,
    (c) => write(c, 'revoke'),
  );
  router.post(
    '/appcenter/users/:email/enable',
    signed,
    describe('appCenterEnable', 'Enable an OIDC user', object),
    email,
    (c) => write(c, 'enable'),
  );
  router.post(
    '/appcenter/users/:email/revoke-sessions',
    signed,
    describe('appCenterRevokeSessions', 'End all sessions', object),
    email,
    (c) => write(c, 'revokeSessions'),
  );
  return router;
});
