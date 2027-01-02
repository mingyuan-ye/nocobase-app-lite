import type { Knex } from 'knex';
import { lockUserForAdministration } from '@nocobase/app-plugin-authentication/server';
import history from '../../database/main/migrations/202701010002_appcenter_history.js';
import backfill from '../../database/main/migrations/202701010003_appcenter_backfill.js';
import activity from '../../database/main/migrations/202701010004_appcenter_activity.js';
import type { DatabaseConnection, MigrationContext } from '@nocobase/db';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createTestApp } from '@nocobase/app-testing/server';
import * as application from '../../server/app.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { createHash, randomUUID } from 'node:crypto';
import { expect, vi, afterEach } from 'vitest';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { cachingToken } from '@nocobase/app-server/caching';
import type { TestApp } from '@nocobase/app-testing/server';
import { appCenterRequest } from '../helpers/appcenter-client.js';
import {
  cloudMailTest,
  rolesForTest,
  post,
  mockProvider,
  approveDevice,
  origin,
} from '../helpers/cloud-mail.js';
import { allowedAddress } from '../../server/modules/appcenter-connector/signature.js';
import migration from '../../database/main/migrations/202701010001_appcenter.js';

afterEach(() => {
  vi.useRealTimers();
});
const key = randomUUID();
const env = {
  APPCENTER_ENABLED: 'true',
  APPCENTER_CONNECTOR_SECRET: key,
  APPCENTER_ASSIGNABLE_ROLES: 'staff,member,root,managers',
  APP_VERSION: 'v1.2.3',
};
const test = cloudMailTest('allowlist', env);
const email = 'person@toy666.me';
const person = { sub: 'employee', email, email_verified: true };
const grant = '/grants/' + encodeURIComponent(email);
const user = '/users/' + email;
const signed = (path: string, method = 'GET', data?: unknown) =>
  appCenterRequest(origin + '/main', key, path, method, data);
function api(app: TestApp) {
  const request = async (path: string, method?: string, data?: unknown) =>
    app.fetch(signed(path, method, data));
  const read = async (path: string, method?: string, data?: unknown) => {
    const response = await request(path, method, data);
    expect(response.status).toBe(200);
    expect(response.headers.get('Set-Cookie')).toBeNull();
    return (await response.json()).data;
  };
  return {
    request,
    read,
    invite: (roles = ['staff']) => read(grant, 'PUT', { roles }),
  };
}
async function login(app: TestApp, cleanup: (fn: () => void) => void) {
  await rolesForTest(app.application);
  const provider = await mockProvider(app.request);
  cleanup(provider.close);
  const client = api(app);
  await client.invite();
  const first = await provider.login(person);
  expect(first.session?.user.email).toBe(email);
  return { ...client, provider, ...first };
}
for (const [name, overrides] of Object.entries({
  off: { APPCENTER_ENABLED: 'false' },
  missing: { APPCENTER_CONNECTOR_SECRET: '' },
  short: { APPCENTER_CONNECTOR_SECRET: 'short' },
  noOidc: { AUTH_TOY666_ENABLED: 'false' },
})) {
  const test = cloudMailTest('allowlist', { ...env, ...overrides });
  test('01 hides all connector routes: ' + name, async ({ testApp }) => {
    const absent = await testApp.request('/missing');
    const { error } = await absent.json();
    for (const [path, method] of [
      ['/meta', 'GET'],
      ['/users', 'GET'],
      ['/roles', 'GET'],
      ['/audit', 'GET'],
      [grant, 'PUT'],
      [grant, 'DELETE'],
      [user + '/enable', 'POST'],
      [user + '/revoke-sessions', 'POST'],
    ]) {
      const result = await api(testApp).request(path, method);
      expect(result.status).toBe(404);
      expect((await result.json()).error.reason).toEqual(error.reason);
    }
  });
}
test('02 authenticates exact bytes, query, time, nonce and records denials', async ({
  testApp,
}) => {
  const valid = signed('/meta');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() - 301000);
  const stale = signed('/meta');
  vi.useRealTimers();
  const invalid = signed('/meta');
  invalid.headers.set('X-AppCenter-Signature', '0'.repeat(64));
  const body = signed(grant, 'PUT', { roles: [] });
  expect((await testApp.fetch(valid.clone())).status).toBe(200);
  for (const attempt of [
    invalid,
    stale,
    valid,
    new Request(body, { body: '{ "roles":[] }' }),
    new Request(signed('/users?email=a%40toy666.me').url, {
      headers: signed('/users').headers,
    }),
  ]) {
    expect((await testApp.fetch(attempt)).status).toBe(401);
  }
  const events = await api(testApp).read('/audit');
  expect(
    events.filter((r: { status: number }) => r.status === 401),
  ).toHaveLength(5);
});
{
  const test = cloudMailTest('allowlist', {
    ...env,
    APPCENTER_ALLOWED_IPS: '192.0.2.0/24',
  });
  test('03 ignores untrusted forwarded IPs', async ({ testApp }) => {
    const req = signed('/meta');
    req.headers.set('x-forwarded-for', '192.0.2.4');
    expect((await testApp.fetch(req)).status).toBe(403);
    expect(allowedAddress('::ffff:192.0.2.4', ['192.0.2.0/24'])).toBe(true);
    expect(allowedAddress('2001:db8::5', ['2001:db8::/64'])).toBe(true);
    expect(allowedAddress('192.0.3.4', ['192.0.2.0/24'])).toBe(false);
  });
}
test('04 ignores valid browser sessions', async ({ testApp }) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect((await admin.fetch('/users')).status).toBe(200);
  const response = await admin.fetch('/appcenter/meta');
  expect(response.status).toBe(401);
  expect(response.headers.get('set-cookie')).toBeNull();
});
test('05 reports the actual version, dialect, roles and public features only', async ({
  testApp,
  connection,
}) => {
  const { read } = api(testApp);
  expect(connection.dialect).toBe(
    process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite',
  );
  const meta = await read('/meta');
  const version = await (await testApp.request('/appVersion')).json();
  expect(meta).toMatchObject({
    appName: expect.any(String),
    version: version.data,
    db: connection.dialect,
    connectorVersion: 1,
    baseUrl: origin + '/main',
    features: {
      oidcEnabled: true,
      admission: 'allowlist',
      callbackUrl: origin + '/main/api/auth/callback/toy666',
    },
  });
  for (const name of [
    'commit',
    'builtAt',
    'deployedAt',
    'env',
    'framework',
    'activeUsers7d',
    'userCount',
  ])
    expect(meta).toHaveProperty(name);
  expect(JSON.stringify(meta)).not.toContain(key);
  expect(await read('/roles')).toContainEqual(
    expect.objectContaining({
      name: 'root',
      sensitive: true,
      assignable: false,
      settingsUrl: origin + '/main/settings/roles/root/edit',
    }),
  );
});
test('06 consumes one normalized invitation on verified first login', async ({
  testApp,
  onTestFinished,
}) => {
  const { read: beforeLogin } = api(testApp);
  const expiresAt = new Date(Date.now() + 3600000).toISOString();
  for (let i = 0; i < 2; i++)
    await beforeLogin('/grants/' + email.toUpperCase(), 'PUT', {
      roles: [],
      expiresAt,
    });
  expect((await beforeLogin('/users?email=' + email)).invitations).toHaveLength(
    1,
  );
  const { read } = await login(testApp, onTestFinished);
  const data = await read(
    '/users?email=' + encodeURIComponent(email) + '&page=1&pageSize=1',
  );
  expect(data.users[0]).toMatchObject({
    email,
    oidcBound: true,
    disabled: false,
    roles: ['member', 'staff'],
  });
  expect(data.invitations[0]).toMatchObject({
    email,
    roles: ['staff'],
    expiresAt: null,
    consumedAt: expect.any(String),
  });
});
test('07 replaces bound roles, preserves member and never implicitly enables', async ({
  testApp,
  onTestFinished,
}) => {
  const { invite, read } = await login(testApp, onTestFinished);
  expect(await invite([])).toMatchObject({ roles: ['member'] });
  await read(grant, 'DELETE');
  expect(await invite()).toMatchObject({
    disabled: true,
    roles: ['member', 'staff'],
  });
});
test('08 rejects protected changes and unknown, unlisted or foreign grants', async ({
  app,
  testApp,
  onTestFinished,
}) => {
  const { session, request, read } = await login(testApp, onTestFinished);
  const sets = app.container.resolve(authorizationToken).permissionSets;
  await sets.create({ key: 'elsewhere', grants: [] });
  for (const role of ['root', 'managers', 'elsewhere', 'missing']) {
    expect((await request(grant, 'PUT', { roles: [role] })).status).toBe(422);
  }
  expect(
    (await request('/grants/a@other.example', 'PUT', { roles: [] })).status,
  ).toBe(422);
  for (const permissionSet of ['managers', 'root']) {
    const assignment = await sets.assign({
      subject: { type: 'user', id: session.user.id },
      permissionSet,
    });
    expect((await request(grant, 'PUT', { roles: [] })).status).toBe(422);
    expect((await read('/users?email=' + email)).users[0].roles).toEqual(
      expect.arrayContaining(['member', 'staff', permissionSet]),
    );
    await sets.revoke(assignment.id);
  }
});
test('09 preserves a local password account on every write', async ({
  testApp,
  connection: { query },
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch(
    '/users',
    post({
      email,
      name: 'local',
      username: 'legacy',
      password: randomUUID() + 'a8!',
    }),
  );
  expect(created.status).toBe(201);
  const state = async () =>
    Promise.all(
      [
        'user',
        'account',
        'authorizationPermissionSetAssignments',
        'identityInvitations',
      ].map((t) => query.selectFrom(t).selectAll().execute()),
    );
  const before = await state();
  const { read } = api(testApp);
  for (const [path, method] of [
    [grant, 'PUT'],
    [grant, 'DELETE'],
    [user + '/enable', 'POST'],
    [user + '/revoke-sessions', 'POST'],
  ]) {
    expect(
      await read(path, method, method === 'PUT' ? { roles: [] } : undefined),
    ).toMatchObject({ conflict: 'unbound-local-account' });
  }
  expect(await state()).toEqual(before);
});
test('10 revokes cookies, device approvals, sign-in and unused invitations', async ({
  testApp,
  onTestFinished,
}) => {
  const { read, provider, headers } = await login(testApp, onTestFinished);
  const exchange = await approveDevice(testApp.request, headers);
  const session = () =>
    testApp.request('/authorization/permissions', { headers });
  expect((await session()).status).toBe(200);
  expect(await read(grant, 'DELETE')).toMatchObject({
    disabled: true,
    sessionsRevoked: true,
  });
  expect((await session()).status).toBe(401);
  expect((await exchange()).ok).toBe(false);
  expect((await provider.login(person)).session).toBeNull();
  const next = '/grants/next@toy666.me';
  await read(next, 'PUT', { roles: ['staff'] });
  await read(next, 'DELETE');
  expect((await read('/users?email=next@toy666.me')).invitations).toEqual([]);
});
test('11 enables explicitly and can revoke sessions without disabling', async ({
  testApp,
  onTestFinished,
}) => {
  const { read, provider } = await login(testApp, onTestFinished);
  await read(grant, 'DELETE');
  expect(await read(user + '/enable', 'POST')).toMatchObject({
    disabled: false,
  });
  const { headers, session } = await provider.login(person);
  expect(session.user.email).toBe(email);
  expect(await read(user + '/revoke-sessions', 'POST')).toMatchObject({
    disabled: false,
    sessionsRevoked: true,
  });
  expect(
    (await testApp.request('/authorization/permissions', { headers })).status,
  ).toBe(401);
});
test('12 records local role and account changes with actor and snapshots', async ({
  testApp,
  onTestFinished,
}) => {
  const { session, read } = await login(testApp, onTestFinished);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const path = '/users/' + session.user.id;
  expect(
    (
      await admin.fetch(path + '/roleScopes/app', {
        ...post({ value: ['member'] }),
        method: 'PUT',
      })
    ).status,
  ).toBe(200);
  for (const action of ['disable', 'enable'])
    expect((await admin.fetch(path + '/' + action, post({}))).status).toBe(200);
  const events = await read('/audit?limit=3');
  expect(events.map((event: { action: string }) => event.action)).toEqual([
    'enable',
    'disable',
    'roles',
  ]);
  expect(events[2]).toMatchObject({
    actor: admin.user.id,
    target: session.user.id,
    before: { roles: ['member', 'staff'] },
    after: { roles: ['member'] },
  });
  expect(events[1]).toMatchObject({
    before: { disabled: false },
    after: { disabled: true },
  });
});
test('13 shares atomic nonce claims across independent instances', async ({
  app,
  testApp,
  onTestFinished,
}) => {
  const other = await createTestApp({
    createServer: createStandaloneServer,
    server: {
      env: {
        ...env,
        AUTH_TOY666_CLIENT_ID: 'test',
        AUTH_TOY666_CLIENT_SECRET: randomUUID(),
      },
    },
    config: { auth: { secret: randomUUID() } },
  });
  onTestFinished(() => other.close());
  const shared = app.container
    .resolve(cachingToken)
    .getCounter({ namespace: 'appcenter.nonces' });
  const stub = vi
    .spyOn(other.application.container.resolve(cachingToken), 'getCounter')
    .mockReturnValue(shared);
  const request = signed('/meta');
  expect((await testApp.fetch(request.clone())).status).toBe(200);
  expect((await other.fetch(request.clone())).status).toBe(401);
  expect(stub).toHaveBeenCalled();
  stub.mockRestore();
  await shared.reset(
    createHash('sha256')
      .update(request.headers.get('X-AppCenter-Nonce')!)
      .digest('hex'),
  );
  expect((await testApp.fetch(request)).status).toBe(401);
});
function migrate(db: DatabaseConnection, run: typeof history.up) {
  return db.transaction(async (connection) => {
    const { builder, query } = connection;
    await run({ builder, query, connection } as MigrationContext);
  });
}

async function removeLoginHistory(connection: DatabaseConnection) {
  await migrate(connection, activity.down!);
  await migrate(connection, history.down!);
}

async function installLoginHistory(connection: DatabaseConnection) {
  await migrate(connection, history.up);
  await migrate(connection, backfill.up);
  await migrate(connection, activity.up);
}

test('reverses and reapplies the connector schema', async ({ connection }) => {
  const { builder } = connection;
  await removeLoginHistory(connection);
  expect(await builder.getCollection('appCenterLogins')).toBeFalsy();
  await migrate(connection, migration.down!);
  expect(await builder.getCollection('appCenterAudit')).toBeFalsy();
  await migrate(connection, migration.up);
  await installLoginHistory(connection);
  expect(await builder.getCollection('appCenterLogins')).toBeDefined();
  expect(await builder.getCollection('appCenterNonces')).toBeDefined();
});

test('14 runs the reference client and README curl through the mounted app', async ({
  testApp,
  onTestFinished,
}) => {
  const server = createServer(async (req, res) => {
    const response = await testApp.fetch(
      new Request(origin + req.url, {
        headers: req.headers as Record<string, string>,
      }),
    );
    res.writeHead(response.status);
    res.end(await response.text());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Expected TCP listener');
  const base = 'http://127.0.0.1:' + address.port + '/main';
  const response = await fetch(appCenterRequest(base, key, '/meta'));
  expect(response.status).toBe(200);
  const markdown = await readFile('README.MD', 'utf8');
  const script = markdown
    .split('<!-- appcenter-meta -->')[1]
    .split('```bash')[1]
    .split('```')[0];
  const { stdout } = await promisify(execFile)('bash', ['-c', script], {
    env: {
      PATH: process.env.PATH,
      APP_URL: base,
      APPCENTER_CONNECTOR_SECRET: key,
    },
  });
  expect(JSON.parse(stdout)).toEqual(await response.json());
});

test('keeps the last root active while invalidating all its sessions', async ({
  app,
  testApp,
  onTestFinished,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { session, headers, read } = await login(testApp, onTestFinished);
  const roles = app.container.resolve(authorizationToken).permissionSets;
  await roles.assign({
    permissionSet: 'root',
    subject: { type: 'user', id: session.user.id },
  });
  await roles.replaceSubjectAssignments({
    subject: { type: 'user', id: admin.user.id },
    managedPermissionSets: ['root'],
    permissionSets: [],
  });
  expect((await api(testApp).request(user + '/enable', 'POST')).status).toBe(
    422,
  );
  expect(await read(grant, 'DELETE')).toMatchObject({
    disabled: false,
    lastRootProtected: true,
    sessionsRevoked: true,
  });
  expect((await testApp.request('/users', { headers })).status).toBe(401);
});

test('reports effective status and no secret to settings administrators', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await api(testApp).read('/meta');
  const { data } = await (await admin.fetch('/identity/info')).json();
  expect(data.connector).toEqual({
    enabled: true,
    connectorVersion: 1,
    lastCalledAt: expect.any(String),
    lastStatus: 200,
    secretWarning: false,
  });
  expect(JSON.stringify(data)).not.toContain(key);
});

test('audits direct assignment and revocation from role settings', async ({
  testApp,
  onTestFinished,
}) => {
  const { session, read, invite } = await login(testApp, onTestFinished);
  await invite([]);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const url = '/authorization/permissionSets/staff/assignments';
  const response = await admin.fetch(
    url,
    post({ subject: { type: 'user', id: session.user.id } }),
  );
  expect(response.status).toBe(201);
  const { data } = await response.json();
  const removed = await admin.fetch(url + '/' + data.id, {
    method: 'DELETE',
    headers: { origin },
  });
  expect(removed.status).toBe(204);
  const events = await read('/audit?limit=2');
  expect(events[0]).toMatchObject({
    actor: admin.user.id,
    before: { roles: ['member', 'staff'] },
    after: { roles: ['member'] },
  });
  expect(events[1]).toMatchObject({
    actor: admin.user.id,
    before: { roles: ['member'] },
    after: { roles: ['member', 'staff'] },
  });
});

test('rolls back connector and local changes if the audit cannot commit', async ({
  testApp,
  onTestFinished,
  database,
}) => {
  const { session, request } = await login(testApp, onTestFinished);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await database.builder().dropCollection('appCenterAudit');
  expect((await request(grant, 'PUT', { roles: [] })).status).toBe(500);
  const newEmail = 'new@toy666.me';
  expect(
    (
      await admin.fetch(
        '/users',
        post({
          email: newEmail,
          name: 'New',
          password: randomUUID() + 'a8!',
          roleScopes: { app: ['staff'] },
        }),
      )
    ).status,
  ).toBe(500);
  expect(
    await database
      .query()
      .selectFrom('user')
      .where('email', '=', newEmail)
      .exists(),
  ).toBe(false);
  expect(
    (await admin.fetch('/users/' + session.user.id + '/disable', post({})))
      .status,
  ).toBe(500);
  const { data } = await (
    await admin.fetch('/users/' + session.user.id)
  ).json();
  expect(data.roleScopes.app.sort()).toEqual(['member', 'staff']);
  expect(data.disabledAt).toBeNull();
});

for (const permissionSet of ['managers', 'root']) {
  test(
    'protects bound ' + permissionSet + ' from revocation and enabling',
    async ({ app, testApp, onTestFinished }) => {
      const { session, headers, read, request } = await login(
        testApp,
        onTestFinished,
      );
      const id = session.user.id;
      const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
      await app.container.resolve(authorizationToken).permissionSets.assign({
        subject: { type: 'user', id },
        permissionSet,
      });
      const state = async () => (await read('/users?email=' + email)).users[0];
      const before = await state();
      expect(before.roles).toContain(permissionSet);
      expect((await request(grant, 'DELETE')).status).toBe(422);
      expect((await request(user + '/enable', 'POST')).status).toBe(422);
      expect(await state()).toEqual(before);
      const permissions = () =>
        testApp.request('/authorization/permissions', { headers });
      expect((await permissions()).status).toBe(200);
      expect(await read(user + '/revoke-sessions', 'POST')).toMatchObject({
        sessionsRevoked: true,
        disabled: false,
      });
      expect((await permissions()).status).toBe(401);
      expect(
        (await admin.fetch('/users/' + id + '/disable', post({}))).status,
      ).toBe(200);
      expect((await request(user + '/enable', 'POST')).status).toBe(422);
      expect((await request(grant, 'DELETE')).status).toBe(422);
      expect(await state()).toEqual({ ...before, disabled: true });
    },
  );
}

test('audits initial roles once and accepts the UTC event time as since', async ({
  app,
  testApp,
  connection,
}) => {
  await rolesForTest(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const input = post({
    email,
    name: 'New',
    password: randomUUID() + 'a8!',
    roleScopes: { app: ['staff'] },
  });
  const started = Date.now();
  const response = await admin.fetch('/users', input);
  expect(response.status).toBe(201);
  const { data } = await response.json();
  expect((await admin.fetch('/users', input)).status).toBe(201);
  const { read } = api(testApp);
  const events = await read('/audit');
  expect(events).toHaveLength(1);
  const [event] = events;
  expect(event).toMatchObject({
    actor: admin.user.id,
    target: data.id,
    action: 'roles',
    status: 201,
    before: { roles: [] },
    after: { roles: ['staff'], email },
  });
  expect(event.occurredAt).toMatch(/Z$/u);
  expect(Date.parse(event.occurredAt)).toBeGreaterThanOrEqual(started);
  expect(Date.parse(event.occurredAt)).toBeLessThanOrEqual(Date.now());
  const stored = await connection.query
    .selectFrom('appCenterAudit')
    .where('id', '=', event.id)
    .value('occurredAt');
  expect(stored instanceof Date ? stored.toISOString() : stored).toEqual(
    event.occurredAt,
  );
  expect(
    await read('/audit?since=' + encodeURIComponent(event.occurredAt)),
  ).toEqual(events);
  expect(
    await read(
      '/audit?since=' +
        new Date(Date.parse(event.occurredAt) + 1).toISOString(),
    ),
  ).toEqual([]);
});

test('retains login statistics across sign-out and revocation and expires activity after seven days', async ({
  testApp,
  onTestFinished,
}) => {
  const { read, headers, provider, session } = await login(
    testApp,
    onTestFinished,
  );
  const metrics = async () => ({
    active: (await read('/meta')).activeUsers7d,
    last: (await read('/users?email=' + email)).users[0].lastLoginAt,
  });
  const first = await metrics();
  expect(first).toEqual({ active: 1, last: expect.stringMatching(/Z$/u) });
  expect(first.last).toBe(new Date(session.session.createdAt).toISOString());
  const out = post({});
  expect(
    (
      await testApp.request('/auth/sign-out', {
        ...out,
        headers: { ...out.headers, ...headers },
      })
    ).status,
  ).toBe(200);
  expect(await metrics()).toEqual(first);
  const second = await provider.login(person);
  const next = await metrics();
  expect(next.last).toBe(
    new Date(second.session.session.createdAt).toISOString(),
  );
  await read(user + '/revoke-sessions', 'POST');
  expect(await metrics()).toEqual(next);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + 8 * 86400000);
  expect(await metrics()).toEqual({ ...next, active: 0 });
});

for (const scenario of ['renewal', 'upgrade'] as const) {
  test(`${scenario} counts a renewed session without moving the login time`, async ({
    testApp,
    connection,
  }) => {
    const { read } = api(testApp);
    const day = 86400000;
    const now = Date.now();
    const loginAt = new Date(now - 9 * day);
    const renewedAt = new Date(now - 4 * day);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(loginAt);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    vi.setSystemTime(renewedAt);
    const response = await admin.fetch('/auth/get-session');
    expect(response.status).toBe(200);
    const { session } = await response.json();
    expect(session.createdAt).toBe(loginAt.toISOString());
    expect(session.updatedAt).toBe(renewedAt.toISOString());
    vi.setSystemTime(now);

    if (scenario === 'upgrade') {
      // 丢弃历史表，只保留认证插件创建和续期的会话。
      await removeLoginHistory(connection);
      await installLoginHistory(connection);
    }
    const stats = async () => ({
      activeUsers7d: (await read('/meta')).activeUsers7d,
      lastLoginAt: (await read('/users?email=' + admin.user.email)).users[0]
        .lastLoginAt,
    });
    const lastActiveAt = await connection.query
      .selectFrom('appCenterLogins')
      .where('userId', '=', admin.user.id)
      .value('lastActiveAt');
    expect(new Date(String(lastActiveAt))).toEqual(renewedAt);
    const lastLoginAt = loginAt.toISOString();
    expect(await stats()).toEqual({ activeUsers7d: 1, lastLoginAt });
    vi.setSystemTime(renewedAt.getTime() + 7 * day + 1);
    expect(await stats()).toEqual({ activeUsers7d: 0, lastLoginAt });
  });
}

test('backfills the latest valid session per person on upgrade', async ({
  testApp,
  connection,
}) => {
  const { read } = api(testApp);
  await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const stats = async () => ({
    active: (await read('/meta')).activeUsers7d,
    last: (await read('/users?email=' + admin.user.email)).users[0].lastLoginAt,
  });
  await removeLoginHistory(connection);
  const sessions = await connection.query
    .selectFrom('session')
    .where('expiresAt', '>', new Date())
    .orderBy('createdAt', 'desc')
    .pluck<string>('createdAt');
  expect(sessions).toHaveLength(2);
  const expected = { active: 1, last: new Date(sessions[0]).toISOString() };
  await installLoginHistory(connection);
  expect((await admin.fetch('/users')).status).toBe(200);
  expect(await stats()).toEqual(expected);

  const latest = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const after = await stats();
  expect(after.last).not.toBe(expected.last);
  expect((await latest.fetch('/auth/sign-out', post({}))).status).toBe(200);
  await migrate(connection, activity.down!);
  await migrate(connection, backfill.up);
  await migrate(connection, activity.up);
  expect(await stats()).toEqual(after);
});

test('excludes expired sessions from the login backfill', async ({
  testApp,
  connection,
}) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() - 9 * 86400000);
  await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  vi.useRealTimers();
  const expiry = await connection.query
    .selectFrom('session')
    .value('expiresAt');
  expect(Date.parse(String(expiry))).toBeLessThan(Date.now());
  await removeLoginHistory(connection);
  await installLoginHistory(connection);
  expect(await connection.query.selectFrom('appCenterLogins').exists()).toBe(
    false,
  );
});

test('converts legacy audit timestamps to UTC and includes the event at its own since boundary', async ({
  testApp,
  connection,
}) => {
  await removeLoginHistory(connection);
  const occurredAt = new Date('2026-06-01T02:03:04.567Z');
  await connection.query
    .insertInto('appCenterAudit')
    .values({
      actor: 'appcenter',
      action: 'grant',
      status: 200,
      occurredAt,
    })
    .execute();
  await installLoginHistory(connection);
  const { read } = api(testApp);
  const [event] = await read('/audit');
  expect(event.occurredAt).toBe(occurredAt.toISOString());
  expect(
    await read('/audit?since=' + encodeURIComponent(event.occurredAt)),
  ).toEqual([event]);
  expect(
    await read(
      '/audit?since=' + new Date(occurredAt.getTime() + 1).toISOString(),
    ),
  ).toEqual([]);
});

test('keeps the later login when the earlier request finishes last', async ({
  onTestFinished,
}) => {
  const waiting = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const times: Date[] = [];
  const { createApp } = application;
  const factory = vi
    .spyOn(application, 'createApp')
    .mockImplementation((runtime) => {
      runtime.config.overrideRuntimeValues({
        'auth.databaseHooks.session.create.after': async ({
          createdAt,
        }: {
          createdAt: Date;
        }) => {
          times.push(createdAt);
          if (times.length === 1) {
            waiting.resolve();
            await resume.promise;
          }
        },
      });
      return createApp(runtime);
    });
  onTestFinished(() => factory.mockRestore());
  const app = await createTestApp({
    createServer: createStandaloneServer,
    server: {
      env: {
        ...env,
        AUTH_TOY666_CLIENT_ID: 'test',
        AUTH_TOY666_CLIENT_SECRET: randomUUID(),
      },
    },
    config: { auth: { secret: randomUUID() } },
  });
  onTestFinished(() => app.close());
  const { read } = api(app);
  const last = async () =>
    (await read('/users?email=' + DEFAULT_ADMIN_CREDENTIALS.email)).users[0]
      .lastLoginAt;
  const first = signIn(app, DEFAULT_ADMIN_CREDENTIALS);
  try {
    await waiting.promise;
    await signIn(app, DEFAULT_ADMIN_CREDENTIALS);
    expect(times[1].getTime()).toBeGreaterThan(times[0].getTime());
    expect(await last()).toBe(times[1].toISOString());
  } finally {
    resume.resolve();
    await first;
  }
  expect(await last()).toBe(times[1].toISOString());
});

test('bounds denial audits independently of nonce and endpoint and reopens the next minute', async ({
  testApp,
}) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const burst = async () =>
    Promise.all(
      Array.from({ length: 12 }, (_, i) => {
        const attempt = signed(i % 2 ? '/meta' : '/roles');
        attempt.headers.set('X-AppCenter-Signature', '1'.repeat(64));
        return testApp.fetch(attempt).then((res) => res.status);
      }),
    );
  expect(await burst()).toEqual(Array(12).fill(401));
  const { read } = api(testApp);
  expect(await read('/audit')).toHaveLength(5);
  vi.setSystemTime(Date.now() + 60000);
  expect((await testApp.request('/appcenter/meta')).status).toBe(401);
  expect(await read('/audit')).toHaveLength(6);
});

if (process.env.NOCOBASE_TEST_DB_DIALECT === 'postgres') {
  test('serializes connector changes and local disable behind platform role locks before locking the user', async ({
    app,
    testApp,
    connection,
    onTestFinished,
  }) => {
    expect(connection.dialect).toBe('postgres');
    const { request, session } = await login(testApp, onTestFinished);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const id = session.user.id;
    const roles = app.container.resolve(authorizationToken).permissionSets;
    for (const run of [
      () => request(grant, 'PUT', { roles: [] }),
      () => admin.fetch('/users/' + id + '/disable', post({})),
      () => request(grant, 'DELETE'),
    ]) {
      // 模拟平台删除事务。观察到对方确实等待角色锁后，本事务必须仍能先锁用户。
      let result: Promise<Response>;
      await connection.transaction(async (tx) => {
        await roles
          .withTransaction(tx)
          .assertSubjectRemovable({ type: 'user', id });
        const observer = await tx.client<Knex>();
        result = run();
        await vi.waitFor(async () => {
          const { rows } = await observer.raw(
            'select 1 from pg_stat_activity where datname = current_database() and pg_backend_pid() = any(pg_blocking_pids(pid))',
          );
          expect(rows).toHaveLength(1);
        });
        await lockUserForAdministration(tx, id);
      });
      expect((await result!).status).toBe(200);
    }
  });
}
