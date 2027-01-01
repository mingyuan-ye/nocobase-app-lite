import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createTestApp } from '@nocobase/app-testing/server';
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
test('reverses and reapplies the connector schema', async ({ database }) => {
  const context = { builder: database.builder() };
  await migration.down!(
    context as Parameters<NonNullable<typeof migration.down>>[0],
  );
  expect(await context.builder.getCollection('appCenterAudit')).toBeFalsy();
  await migration.up(context as Parameters<typeof migration.up>[0]);
  expect(await context.builder.getCollection('appCenterNonces')).toBeDefined();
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
