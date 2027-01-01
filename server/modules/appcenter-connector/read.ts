import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';
import { z } from 'zod';
import project from '../../../.nb-studio/project.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { runningVersion } from '../../routes/app-version.js';
import { identityInfo } from '../identity-oidc/status.js';
import { parseRoles } from '../identity-oidc/settings.js';
import { connectorVersion } from './status.js';
import { rolePolicy } from './grants.js';

function baseUrl(app: Application, url: string) {
  const origin =
    app.config.get<string>('app.publicOrigin')?.trim() || new URL(url).origin;
  return (
    origin.replace(/\/$/u, '') +
    (app.config.get<string>('app.publicBasePath') ?? '').replace(/\/$/u, '')
  );
}

function people(db: DatabaseConnection) {
  return db.query
    .selectFrom('user')
    .where('kind', '=', 'person')
    .where('deletedAt', 'is', null);
}

export async function meta(
  app: Application,
  db: DatabaseConnection,
  url: string,
) {
  const info = identityInfo(app.config, url);
  const total = await people(db)
    .select((eb) => [eb.fn.countAll().as('total')])
    .executeTakeFirstOrThrow();
  const active = await people(db)
    .innerJoin('session', 'session.userId', 'user.id')
    .where('session.updatedAt', '>=', new Date(Date.now() - 7 * 86400000))
    .select((eb) => [eb.fn.count('session.userId').distinct().as('total')])
    .executeTakeFirstOrThrow();
  return {
    appName: app.appName || null,
    version: runningVersion(app),
    commit: app.config.get<string>('app.commit') || null,
    builtAt: app.config.get<string>('app.builtAt') ?? null,
    deployedAt: app.config.get<string>('app.deployedAt') ?? null,
    env: app.config.get<string>('app.env') ?? null,
    baseUrl: baseUrl(app, url),
    framework: {
      nocobase: manifest.nocobase?.defaultTemplateVersion ?? null,
      template: '1.19.0',
    },
    connectorVersion,
    db: db.dialect,
    userCount: Number(total.total),
    activeUsers7d: Number(active.total),
    features: {
      ...project.features,
      oidcEnabled: info.enabled,
      admission: info.admission,
      callbackUrl: info.redirectUri,
    },
  };
}

export async function listRoles(
  app: Application,
  db: DatabaseConnection,
  url: string,
) {
  const { sets, sensitive, assignable } = rolePolicy(app);
  const counts = await people(db)
    .innerJoin(
      'authorizationPermissionSetAssignments as a',
      'a.subjectId',
      'user.id',
    )
    .where('a.subjectType', '=', 'user')
    .groupBy('a.permissionSetKey')
    .select((eb) => ['a.permissionSetKey', eb.fn.countAll().as('total')])
    .execute();
  const totals = new Map(
    counts.map((r) => [r.permissionSetKey, Number(r.total)]),
  );
  return (await sets.list())
    .filter((role) => !sets.protection(role.key)?.hidden)
    .map(({ key, title }) => ({
      name: key,
      title: typeof title === 'string' ? title : (title?.key ?? null),
      description: null,
      system: !!sets.protection(key) || key === 'member',
      sensitive: sensitive(key),
      assignable: assignable(key),
      userCount: totals.get(key) ?? 0,
      settingsUrl:
        baseUrl(app, url) +
        '/settings/roles/' +
        encodeURIComponent(key) +
        '/edit',
    }));
}

export const usersQuery = z.object({
  email: z.union([z.email().max(320), z.literal('')]).optional(),
  page: z.coerce.number().int().min(1).max(10000000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export async function listUsers(
  db: DatabaseConnection,
  { email, page, pageSize }: z.infer<typeof usersQuery>,
) {
  const offset = (page - 1) * pageSize;
  let users = people(db).select(['id', 'email', 'name', 'disabledAt']);
  let grants = db.query
    .selectFrom('identityInvitations')
    .select(['email', 'roles', 'expiresAt', 'consumedAt']);
  if (email) {
    users = users.where((eb) =>
      eb(eb.fn.lower('email'), '=', email.toLowerCase()),
    );
    grants = grants.where('email', '=', email.toLowerCase());
  }
  const invitations = await grants
    .orderBy('email', 'asc')
    .limit(pageSize)
    .offset(offset)
    .execute();
  const rows = await users
    .orderBy('id', 'asc')
    .limit(pageSize)
    .offset(offset)
    .execute();
  const ids = rows.map((row) => row.id);
  const bindings = ids.length
    ? await db.query
        .selectFrom('account')
        .where('userId', 'in', ids)
        .where('providerId', '=', 'toy666')
        .where('pendingEmail', 'is', null)
        .pluck('userId')
    : [];
  const sessions = ids.length
    ? await db.query
        .selectFrom('session')
        .where('userId', 'in', ids)
        .groupBy('userId')
        .select((eb) => ['userId', eb.fn.max('createdAt').as('lastLoginAt')])
        .execute()
    : [];
  const assignments = ids.length
    ? await db.query
        .selectFrom('authorizationPermissionSetAssignments')
        .where('subjectType', '=', 'user')
        .where('subjectId', 'in', ids)
        .select(['subjectId', 'permissionSetKey'])
        .orderBy('permissionSetKey', 'asc')
        .execute()
    : [];
  return {
    users: rows.map(({ id, email, name, disabledAt }) => ({
      id,
      email,
      name,
      disabled: disabledAt != null,
      oidcBound: bindings.includes(id),
      roles: assignments
        .filter((a) => a.subjectId === id)
        .map((a) => a.permissionSetKey),
      lastLoginAt: sessions.find((s) => s.userId === id)?.lastLoginAt ?? null,
    })),
    invitations: invitations.map((row) => ({
      ...row,
      roles: parseRoles(row.roles),
    })),
  };
}
export const auditQuery = z.object({
  since: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export async function listAudit(
  db: DatabaseConnection,
  { since, limit }: z.infer<typeof auditQuery>,
) {
  let events = db.query
    .selectFrom('appCenterAudit')
    .selectAll()
    .where('action', '!=', 'read');
  if (since) events = events.where('occurredAt', '>=', new Date(since));
  const rows = await events
    .orderBy('occurredAt', 'desc')
    .orderBy('id', 'desc')
    .limit(limit)
    .execute();
  const parse = (value: unknown): unknown =>
    typeof value === 'string' ? JSON.parse(value) : value;
  return rows.map((row) => ({
    ...row,
    before: parse(row.before),
    after: parse(row.after),
  }));
}
