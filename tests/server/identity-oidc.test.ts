import { createHash, randomUUID } from 'node:crypto';
import {
  createAppTest,
  createTestApp,
  createTestAppConfig,
} from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { auditServiceToken } from '@nocobase/audit';
import { databaseManagerToken } from '@nocobase/db';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { it, expect, vi, describe, onTestFinished as cleanup } from 'vitest';
import * as application from '../../server/app.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  callbackDescription,
  identityInfo,
} from '../../server/modules/identity-oidc/status.js';

const origin = 'http://localhost';
const issuer = 'https://mail.test';
const clientId = 'test-client';
const secret = randomUUID();
const cloudMailTest = (
  admission = 'domain',
  env: Record<string, string> = {},
) =>
  createAppTest({
    createServer: (options) =>
      createStandaloneServer({
        ...options,
        env: {
          ...options?.env,
          AUTH_TOY666_CLIENT_ID: clientId,
          AUTH_TOY666_CLIENT_SECRET: secret,
          AUTH_TOY666_ISSUER: issuer,
          AUTH_TOY666_ENABLED: 'true',
          AUTH_TOY666_ADMINS: 'zia@toy666.me',

          ...env,
        },
      }),
    scope: 'test',
    connections: ['main'],
    config: {
      identity: {
        oidc: { admission, defaultRoles: ['staff'], adminRoles: ['managers'] },
      },
      app: { publicOrigin: origin },
      auth: { secret: randomUUID() },
    },
  });
const test = cloudMailTest();

async function rolesForTest(
  app: import('@nocobase/app-server/application').Application,
) {
  const roles = app.container.resolve(authorizationToken).permissionSets;
  await roles.create({ key: 'staff', grants: [] });
  await roles.create({ key: 'managers', grants: [] });
}

function post(body: unknown) {
  return {
    method: 'POST',
    headers: {
      origin,
      'content-type': 'application/json',
      'Idempotency-Key': Date.now() + '.' + randomUUID(),
    },
    body: JSON.stringify(body),
  };
}
function cookie(response: Response) {
  return response.headers
    .getSetCookie()
    .map((x) => x.split(';')[0])
    .join('; ');
}

type RequestApp = (path: string, init?: RequestInit) => Promise<Response>;

async function approveDevice(request: RequestApp, headers: { cookie: string }) {
  const client = { client_id: 'nocobase-cli' };
  const code = await request('/auth/device/code', post(client));
  expect(code.status).toBe(200);
  const { device_code, user_code } = await code.json();
  const claim = await request(
    '/auth/device?user_code=' + encodeURIComponent(user_code),
    { headers },
  );
  expect(claim.status).toBe(200);
  const approval = post({ userCode: user_code });
  const approved = await request('/auth/device/approve', {
    ...approval,
    headers: { ...approval.headers, ...headers },
  });
  expect(approved.status).toBe(200);
  return () =>
    request(
      '/auth/device/token',
      post({
        ...client,
        device_code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    );
}

async function mockProvider(
  request: RequestApp,
  redirectUri = origin + '/main/api/auth/callback/toy666',
) {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  let claims: JWTPayload = {};
  let profile: JWTPayload = {};
  // 按授权码保存 PKCE 与 nonce，允许同一身份并发回调。
  const pending = new Map<
    string,
    { challenge: string | null; nonce: string | null }
  >();
  const realFetch = globalThis.fetch;
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const req = new Request(input, init);
      if (!req.url.startsWith(issuer + '/')) return realFetch(input, init);
      switch (new URL(req.url).pathname) {
        case '/.well-known/openid-configuration':
          return Response.json({
            issuer,
            authorization_endpoint: issuer + '/authorize',
            token_endpoint: issuer + '/token',
            jwks_uri: issuer + '/keys',
            // Cloud Mail advertises OIDC. Omitting this selects plain OAuth
            // in Better Auth and hides differences between profile.id and sub.
            id_token_signing_alg_values_supported: ['RS256'],
            userinfo_endpoint: issuer + '/userinfo',
          });
        case '/userinfo':
          return Response.json(profile);
        case '/keys':
          return Response.json({ keys: [jwk] });
        case '/token': {
          const body = new URLSearchParams(await req.text());
          const grant = pending.get(body.get('code')!);
          expect(grant).toBeDefined();
          expect(body.get('redirect_uri')).toBe(redirectUri);
          expect(body.get('client_secret') === secret).toBe(true);
          expect(
            createHash('sha256')
              .update(body.get('code_verifier')!)
              .digest('base64url'),
          ).toBe(grant!.challenge);
          const idToken = await new SignJWT({
            iss: issuer,
            aud: clientId,
            nonce: grant!.nonce,
            ...claims,
          })
            .setProtectedHeader({ alg: 'RS256' })
            .setIssuedAt()
            .setExpirationTime('5m')
            .sign(privateKey);
          return Response.json({
            id_token: idToken,
            access_token: randomUUID(),
            token_type: 'Bearer',
            expires_in: 300,
          });
        }
        default:
          throw new Error('unexpected endpoint');
      }
    });
  return {
    close: () => fetchMock.mockRestore(),
    async login(identity: JWTPayload, userInfo: JWTPayload = {}) {
      profile = userInfo;
      claims = identity;
      const start = await request(
        '/auth/sign-in/social',
        post({
          provider: 'toy666',
          callbackURL: origin + '/',
          disableRedirect: true,
        }),
      );
      expect(start.status).toBe(200);
      const url = new URL((await start.json()).url);
      expect(url.origin).toBe(issuer);
      const params = url.searchParams;
      expect(params.get('response_type')).toBe('code');
      expect(params.get('scope')).toBe('openid profile email');
      expect(params.get('code_challenge_method')).toBe('S256');
      expect(params.get('redirect_uri')).toBe(redirectUri);
      const nonce = params.get('nonce');
      expect(nonce).toBeTruthy();
      const code = randomUUID();
      pending.set(code, { nonce, challenge: params.get('code_challenge') });
      const path =
        '/auth/callback/toy666?code=' +
        code +
        '&state=' +
        encodeURIComponent(params.get('state')!);
      const response = await request(path, {
        headers: { cookie: cookie(start) },
        redirect: 'manual',
      });
      expect(response.status).toBe(302);
      const headers = { cookie: cookie(response) };
      const session = await request('/auth/get-session', { headers });
      return {
        headers,
        location: response.headers.get('location'),
        session: await session.json(),
      };
    },
  };
}

test('keeps bootstrap password login and blocks passwords for a bound root even after a reset', async ({
  app,
  testApp,
  request,
  onTestFinished,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect((await admin.fetch('/users')).status).toBe(200);
  await rolesForTest(app);
  const provider = await mockProvider(request);
  onTestFinished(provider.close);
  const identity = {
    sub: 'bound',
    email: 'zia@toy666.me',
    email_verified: true,
  };
  const { session } = await provider.login(identity);
  const password = randomUUID() + 'Z8!';
  const reset = await admin.fetch(
    '/users/' + session.user.id + '/resetPassword',
    post({ password }),
  );
  expect(reset.status).toBe(204);
  const attempt = await request(
    '/auth/sign-in/email',
    post({ email: identity.email, password }),
  );
  expect(attempt.status).toBe(403);
  expect(await attempt.json()).toMatchObject({
    code: 'INVALID_EMAIL_OR_PASSWORD',
  });
  expect(cookie(attempt)).not.toContain('session_token');
});

test('revokes sessions and outstanding device grants even for the last root', async ({
  app,
  testApp,
  request,
  connection: { query },
  onTestFinished,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await rolesForTest(app);
  const provider = await mockProvider(request);
  onTestFinished(provider.close);
  const identity = {
    sub: 'sole-root',
    email: 'zia@toy666.me',
    email_verified: true,
  };
  const { headers, session } = await provider.login(identity);
  const roles = app.container.resolve(authorizationToken).permissionSets;
  await roles.replaceSubjectAssignments({
    subject: { type: 'user', id: admin.user.id },
    managedPermissionSets: ['root'],
    permissionSets: [],
  });
  expect((await request('/users', { headers })).status).toBe(200);
  const exchange = await approveDevice(request, headers);
  const issued = await exchange();
  expect(issued.status).toBe(200);
  const bearer = {
    authorization: 'Bearer ' + (await issued.json()).access_token,
  };
  expect((await request('/users', { headers: bearer })).status).toBe(200);
  const first = await approveDevice(request, headers);
  const second = await approveDevice(request, headers);
  expect(
    (await provider.login({ ...identity, email_verified: false })).session,
  ).toBeNull();
  expect((await request('/users', { headers })).status).toBe(401);
  expect((await request('/users', { headers: bearer })).status).toBe(401);
  const accountId = await query
    .selectFrom('account')
    .where('userId', '=', session.user.id)
    .where('providerId', '=', 'toy666')
    .value('id');
  expect(accountId).toBeTruthy();
  for (const path of ['/auth/get-access-token', '/auth/refresh-token']) {
    const options = post({ accountId });
    const result = await request(path, {
      ...options,
      headers: { ...options.headers, ...headers },
    });
    expect(result.status).toBe(401);
  }
  for (const redeem of [first, second]) {
    const denied = await redeem();
    expect(denied.status).toBe(400);
    expect(await denied.json()).toMatchObject({ error: 'invalid_grant' });
  }
  expect(
    await query
      .selectFrom('session')
      .where('userId', '=', session.user.id)
      .exists(),
  ).toBe(false);
});

test('refuses account collisions and invalidates old sessions when verification is lost', async ({
  app,
  request,
  connection,
  onTestFinished,
}) => {
  await rolesForTest(app);
  const provider = await mockProvider(request);
  onTestFinished(provider.close);
  const employee = {
    sub: 'previous',
    email: 'zia@toy666.me',
    email_verified: true,
  };
  const { session, headers } = await provider.login(employee);
  expect(session.user.email).toBe(employee.email);
  expect(
    (await provider.login({ ...employee, sub: 'other' })).session,
  ).toBeNull();
  expect(
    (await provider.login({ ...employee, email_verified: false })).session,
  ).toBeNull();
  expect(
    await (await request('/auth/get-session', { headers })).json(),
  ).toBeNull();
  expect(
    await connection.query
      .selectFrom('authorizationPermissionSetAssignments')
      .select('permissionSetKey')
      .where('subjectId', '=', session.user.id)
      .execute(),
  ).toEqual([]);
  expect((await provider.login(employee)).session).toBeNull();
});

test('requires a complete UserInfo proof for the same subject and mailbox', async ({
  app,
  request,
  onTestFinished,
}) => {
  await rolesForTest(app);
  const provider = await mockProvider(request);
  onTestFinished(provider.close);
  const profile = {
    sub: 'profile',
    email: 'person@toy666.me',
    email_verified: true,
  };
  expect(
    (await provider.login({ sub: 'unrelated' }, profile)).session,
  ).toBeNull();
  for (const [index, [token, info]] of [
    [{ email: profile.email }, { sub: 'other' }],
    [{ email: 'different@toy666.me' }, {}],
    [{ email: profile.email }, { email: undefined }],
    [{ email: profile.email }, { email_verified: false }],
    [{ email: profile.email }, { email_verified: 'true' }],
    [{ email: profile.email, email_verified: 'true' }, {}],
    [{ email_verified: true }, { email_verified: false }],
    [{ email_verified: true }, { email_verified: undefined }],
    [{ email_verified: false }, {}],
  ].entries()) {
    const sub = 'conflict-' + index;
    expect(
      (await provider.login({ sub, ...token }, { ...profile, sub, ...info }))
        .session,
    ).toBeNull();
  }
  const split = { sub: 'flag-only', email_verified: true };
  expect(
    (await provider.login(split, { ...split, email: 'split@toy666.me' }))
      .session?.user.email,
  ).toBe('split@toy666.me');
  expect(
    (await provider.login({ sub: 'profile' }, profile)).session?.user.email,
  ).toBe(profile.email);
  expect(
    (await provider.login({ ...profile, email_verified: false }, profile))
      .session,
  ).toBeNull();
});

test('rejects the wrong issuer, audience or nonce before registering users', async ({
  app,
  request,
  connection,
  onTestFinished,
}) => {
  await rolesForTest(app);
  const provider = await mockProvider(request);
  onTestFinished(provider.close);
  const claims = {
    sub: 'identity',
    email: 'zia@toy666.me',
    email_verified: true,
  };
  for (const invalid of [
    { iss: 'https://other.test' },
    { aud: 'wrong-client' },
    { nonce: 'wrong-nonce' },
  ]) {
    expect(
      (await provider.login({ ...claims, ...invalid })).session,
    ).toBeNull();
  }
  expect(
    await connection.query
      .selectFrom('account')
      .select('id')
      .where('providerId', '=', 'toy666')
      .execute(),
  ).toHaveLength(0);
});

const person = {
  sub: 'employee',
  email: 'person@toy666.me',
  email_verified: true,
};
const path = '/identityInvitations';
describe('allowlist', () => {
  const test = cloudMailTest('allowlist');
  test('requires an unused unexpired invitation only for the first verified subject', async ({
    app,
    testApp,
    request,
    connection: { query },
    onTestFinished,
  }) => {
    await rolesForTest(app);
    const provider = await mockProvider(request);
    onTestFinished(provider.close);
    expect((await request(path)).status).toBe(401);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const before = await query.selectFrom('user').pluck('id');
    const denied = await provider.login(person);
    expect(denied.session).toBeNull();
    expect(denied.location).toContain('admission=denied');
    expect(await query.selectFrom('user').pluck('id')).toEqual(before);
    for (const roles of [['root'], ['managers'], ['unknown']]) {
      expect(
        (await admin.fetch(path, post({ email: person.email, roles }))).status,
      ).toBe(400);
    }
    const data = {
      email: person.email.toUpperCase(),
      roles: ['staff'],
      note: 'engineering',
    };
    const create = post(data);
    const invitation = await admin.fetch(path, create);
    expect(invitation.status).toBe(200);
    const {
      data: { id },
    } = await invitation.json();
    expect(
      (await admin.fetch(path, create)).headers.get('Idempotency-Replayed'),
    ).toBe('true');
    expect((await admin.fetch(path, post(data))).status).toBe(409);
    await query
      .updateTable('identityInvitations')
      .set({ expiresAt: new Date(0) })
      .where('id', '=', id)
      .execute();
    expect((await provider.login(person)).session).toBeNull();
    expect(await query.selectFrom('user').pluck('id')).toEqual(before);
    await query
      .updateTable('identityInvitations')
      .set({ expiresAt: new Date(Date.now() + 60000) })
      .where('id', '=', id)
      .execute();
    const { session, headers } = await provider.login(person);
    expect(session.user.email).toBe(person.email);
    expect(before).not.toContain(session.user.id);
    expect(
      await query
        .selectFrom('authorizationPermissionSetAssignments')
        .where('subjectId', '=', session.user.id)
        .pluck('permissionSetKey'),
    ).toEqual(['staff']);
    expect(await (await admin.fetch(path)).json()).toMatchObject({
      data: {
        items: [
          {
            id,
            email: person.email,
            createdBy: admin.user.id,
            consumedUserId: session.user.id,
            consumedAt: expect.any(String),
            roles: ['staff'],
          },
        ],
      },
    });
    expect((await request(path, { headers })).status).toBe(403);
    const revoke = { ...post({}), method: 'DELETE', body: undefined };
    expect(
      (
        await request(path + '/' + id, {
          ...revoke,
          headers: { ...revoke.headers, ...headers },
        })
      ).status,
    ).toBe(403);
    expect((await admin.fetch(path + '/' + id, revoke)).status).toBe(200);
    expect((await provider.login(person)).session.user.id).toBe(
      session.user.id,
    );
    expect(
      (await provider.login({ ...person, sub: 'another' })).session,
    ).toBeNull();
    expect(
      (await admin.fetch('/users/' + session.user.id + '/disable', post({})))
        .status,
    ).toBe(200);
    expect((await provider.login(person)).session).toBeNull();
  });

  test('audits a collision and preserves the password account, roles, invitation and active session', async ({
    app,
    request,
    testApp,
    connection: { query },
    onTestFinished,
  }) => {
    const provider = await mockProvider(request);
    onTestFinished(provider.close);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const userId = admin.user.id;
    await query
      .updateTable('user')
      .set({ email: person.email })
      .where('id', '=', userId)
      .execute();
    expect(
      (await admin.fetch(path, post({ email: person.email, roles: [] })))
        .status,
    ).toBe(200);
    const snapshot = async () =>
      Promise.all([
        query
          .selectFrom('account')
          .selectAll()
          .where('userId', '=', userId)
          .execute(),
        query
          .selectFrom('authorizationPermissionSetAssignments')
          .where('subjectId', '=', userId)
          .pluck('permissionSetKey'),
        query.selectFrom('identityInvitations').selectAll().execute(),
        query.selectFrom('session').pluck('id'),
      ]);
    const before = await snapshot();
    const audit = app.container.resolve(auditServiceToken);
    const record = vi.spyOn(
      audit as typeof audit & { record: (event: unknown) => Promise<void> },
      'record',
    );
    expect((await provider.login(person)).session).toBeNull();
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'emailConflict',
        outcome: 'denied',
        targets: [{ collection: 'user', key: userId }],
      }),
    );
    expect(await snapshot()).toEqual(before);
    expect((await admin.fetch('/users')).status).toBe(200);
  });
});
test('grants domain roles once and reconciles administrator membership on every login', async ({
  app,
  request,
  connection: { query },
  onTestFinished,
}) => {
  await rolesForTest(app);
  const provider = await mockProvider(request);
  onTestFinished(provider.close);
  const claims = { ...person, email: 'zia@toy666.me' };
  const { session } = await provider.login(claims);
  const id = session.user.id;
  const roles = async () =>
    (
      await query
        .selectFrom('authorizationPermissionSetAssignments')
        .where('subjectId', '=', id)
        .pluck('permissionSetKey')
    ).sort();
  expect(await roles()).toEqual(['managers', 'root', 'staff']);
  const original = app.config.get.bind(app.config);
  const settings = vi
    .spyOn(app.config, 'get')
    .mockImplementation((key) =>
      key === 'identity.systemAdmins' ? '' : original(key),
    );
  onTestFinished(() => settings.mockRestore());
  expect((await provider.login(claims)).session.user.id).toBe(id);
  expect(await roles()).toEqual(['staff']);
  const grant = await approveDevice(
    request,
    (await provider.login(claims)).headers,
  );
  expect(
    (await provider.login({ ...claims, email_verified: false })).session,
  ).toBeNull();
  expect(await roles()).toEqual([]);
  expect(
    await query
      .selectFrom('user')
      .select(['disabledAt', 'verificationEpoch'])
      .where('id', '=', id)
      .executeTakeFirst(),
  ).toMatchObject({ disabledAt: expect.anything(), verificationEpoch: 1 });
  expect((await grant()).status).toBe(400);
});
test('quarantines invalid claims with no grants or mailbox reservation', async ({
  request,
  connection: { query },
  onTestFinished,
}) => {
  const provider = await mockProvider(request);
  onTestFinished(provider.close);
  for (const [index, [email, email_verified]] of [
    ['outsider@evil.com', true],
    [person.email, false],
    ['a@evil.com@toy666.me', true],
    ['x@sub.toy666.me', true],
    ['string@toy666.me', 'true'],
  ].entries()) {
    const sub = String(index);
    expect(
      (await provider.login({ sub, email, email_verified })).session,
    ).toBeNull();
    const accountId = createHash('sha256')
      .update(JSON.stringify([issuer, sub]))
      .digest('hex');
    const user = await query
      .selectFrom('user')
      .selectAll()
      .where('email', '=', accountId + '@toy666.invalid')
      .executeTakeFirstOrThrow();
    expect(user.disabledAt).toBeTruthy();
    expect(
      await query
        .selectFrom('authorizationPermissionSetAssignments')
        .where('subjectId', '=', user.id)
        .exists(),
    ).toBe(false);
    expect(
      await query.selectFrom('user').where('email', '=', email).exists(),
    ).toBe(false);
  }
});

describe('disabled', () => {
  const test = createAppTest({
    scope: 'test',
    createServer: createStandaloneServer,
    connections: ['main'],
    config: { auth: { secret: randomUUID() } },
  });
  test('omits invitation routes by default and reverses the migration', async ({
    database,
    request,
  }) => {
    expect((await request(path)).status).toBe(404);
    const { default: migration } =
      await import('../../database/main/migrations/202612310001_identity_invitations.js');
    const context = { builder: database.builder() };
    await migration.down!(
      context as Parameters<NonNullable<typeof migration.down>>[0],
    );
    expect(
      await context.builder.getCollection('identityInvitations'),
    ).toBeFalsy();
    await migration.up(context as Parameters<typeof migration.up>[0]);
    expect(
      await context.builder.getCollection('identityInvitations'),
    ).toBeTruthy();
  });
});
const credentials = {
  AUTH_TOY666_CLIENT_ID: 'test-client',
  AUTH_TOY666_CLIENT_SECRET: secret,
};

describe('proxy path rewrite', () => {
  const proxyCallback = 'https://proxy.test/mail/callback';
  const test = cloudMailTest('domain', {
    AUTH_TOY666_REDIRECT_URI: proxyCallback,
  });
  test('uses the configured proxy callback for settings, authorization and code exchange', async ({
    app,
    request,
    testApp,
    onTestFinished,
  }) => {
    await rolesForTest(app);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const { data } = await (await admin.fetch('/identity/info')).json();
    expect(data.redirectUri).toBe(proxyCallback);
    const provider = await mockProvider(request, data.redirectUri);
    onTestFinished(provider.close);
    const { session } = await provider.login({
      sub: 'proxy',
      email: 'proxy@toy666.me',
      email_verified: true,
    });
    expect(session.user.email).toBe('proxy@toy666.me');
  });
});

it('preserves application session hooks and password restrictions across provider shutdown and credential loss on the same database', async () => {
  const { createApp } = application;
  const factory = vi
    .spyOn(application, 'createApp')
    .mockImplementation((runtime) => {
      runtime.config.overrideRuntimeValues({
        'auth.databaseHooks.session.create.before': async (session: {
          userAgent?: string;
        }) =>
          session.userAgent === 'deny-session'
            ? false
            : { data: { userAgent: 'application-hook' } },
      });
      return createApp(runtime);
    });
  cleanup(() => factory.mockRestore());
  const fixture = await createTestAppConfig({
    connections: ['main'],
    config: {
      auth: { secret: randomUUID() },
      identity: { oidc: { admission: 'domain' } },
    },
  });
  cleanup(() => fixture.dispose());
  // 同一秒内重启的实例各自从零计数，分开 workerId 避免会话主键冲突。
  let worker = 0;
  const start = async (env: Record<string, string>) => {
    const server = await createStandaloneServer({
      env: {
        APP_CONFIG_FILE: fixture.path,
        APP_STORAGE_DIR: fixture.directory,
        SNOWFLAKE_WORKER_ID: String(worker++),
        APP_BASE_PATH: '/main',
        DB_MIGRATIONS_AUTO_RUN: 'true',
        DB_SEEDS_AUTO_RUN: 'true',
        AUTH_TOY666_ISSUER: issuer,
        ...env,
      },
    });
    const request: RequestApp = async (path, options) =>
      server.fetch(new Request(origin + '/main/api' + path, options));
    const { username, password } = DEFAULT_ADMIN_CREDENTIALS;
    const { query } = server.application.container
      .resolve(databaseManagerToken)
      .connection();
    const sessions = async () =>
      new Set(await query.selectFrom('session').pluck('id'));
    try {
      const existing = await sessions();
      const attempt = post({ username, password });
      const denied = await request('/auth/sign-in/username', {
        ...attempt,
        headers: { ...attempt.headers, 'user-agent': 'deny-session' },
      });
      expect(denied.ok).toBe(false);
      expect((await denied.json()).code).toBe('FAILED_TO_CREATE_SESSION');
      expect(cookie(denied)).not.toContain('session_token');
      expect(await sessions()).toEqual(existing);

      const login = await request(
        '/auth/sign-in/username',
        post({ username, password }),
      );
      expect(login.status).toBe(200);
      const headers = { cookie: cookie(login) };
      const { session } = await (
        await request('/auth/get-session', { headers })
      ).json();
      expect(session.userAgent).toBe('application-hook');
      expect(
        await query
          .selectFrom('session')
          .where('id', '=', session.id)
          .pluck('userAgent'),
      ).toEqual(['application-hook']);
      return { server, request, headers };
    } catch (error) {
      await server.close();
      throw error;
    }
  };
  const email = 'zia@toy666.me';
  const password = randomUUID();
  const local = { username: 'local', password: randomUUID() };
  const active = await start(credentials);
  try {
    const info = await active.request('/identity/info', {
      headers: active.headers,
    });
    const { data } = await info.json();
    expect(data.redirectUri).toBe(origin + '/main/api/auth/callback/toy666');
    const offline = identityInfo(active.server.application.config);
    expect(callbackDescription(offline.redirectUri)).toContain(
      'APP_PUBLIC_ORIGIN',
    );
    expect(offline.redirectUri).toBe('/main/api/auth/callback/toy666');
    const provider = await mockProvider(active.request, data.redirectUri);
    cleanup(provider.close);
    const { session } = await provider.login({
      sub: 'bound',
      email,
      email_verified: true,
    });
    const reset = post({ password });
    const response = await active.request(
      '/users/' + session.user.id + '/resetPassword',
      {
        ...reset,
        headers: { ...reset.headers, ...active.headers },
      },
    );
    expect(response.status).toBe(204);
    const create = post({
      ...local,
      name: 'Local',
      email: 'local@example.test',
    });
    expect(
      (
        await active.request('/users', {
          ...create,
          headers: { ...create.headers, ...active.headers },
        })
      ).status,
    ).toBe(201);
    const denied = await active.request('/auth/sign-in/username', post(local));
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({
      code: 'INVALID_EMAIL_OR_PASSWORD',
    });
    expect(cookie(denied)).not.toContain('session_token');
  } finally {
    await active.server.close();
  }
  for (const env of [
    { ...credentials, AUTH_TOY666_ENABLED: 'false' },
    { AUTH_TOY666_CLIENT_ID: clientId },
  ]) {
    const { server, request, headers } = await start(env);
    try {
      expect(
        await (await request('/authentication/signIn')).text(),
      ).not.toContain('toy666');
      const attempt = await request(
        '/auth/sign-in/email',
        post({ email, password }),
      );
      expect(attempt.status).toBe(403);
      expect(await attempt.json()).toMatchObject({
        code: 'INVALID_EMAIL_OR_PASSWORD',
      });
      expect(cookie(attempt)).not.toContain('session_token');
      const ordinary = await request('/auth/sign-in/username', post(local));
      expect(ordinary.status).toBe(200);
      expect(
        await (
          await request('/auth/get-session', {
            headers: { cookie: cookie(ordinary) },
          })
        ).json(),
      ).toMatchObject({ user: { mustChangePassword: true } });
      expect((await request('/users', { headers })).status).toBe(200);
    } finally {
      await server.close();
    }
  }
});

it.each([
  {
    name: 'requested without credentials',
    requested: true,
    env: {},
    enabled: false,
    missing: 2,
  },
  {
    name: 'id only',
    env: { AUTH_TOY666_CLIENT_ID: 'test-client' },
    enabled: false,
    missing: 1,
  },
  {
    name: 'secret only',
    env: { AUTH_TOY666_CLIENT_SECRET: secret },
    enabled: false,
    missing: 1,
  },
  { name: 'automatic', env: credentials, enabled: true, missing: 0 },
  {
    name: 'appcenter with OIDC',
    requested: true,
    appCenter: true,
    env: credentials,
    enabled: true,
    missing: 0,
  },
  {
    name: 'forced off',
    env: { ...credentials, AUTH_TOY666_ENABLED: 'false' },
    enabled: false,
    missing: 0,
  },
  {
    name: 'appcenter without OIDC',
    appCenter: true,
    env: { APPCENTER_ENABLED: 'true' },
    enabled: false,
    missing: 2,
  },
])(
  'keeps health, provider and protected settings consistent for $name',
  async ({ env, enabled, missing, requested = false, appCenter = false }) => {
    const runtime = await createTestApp({
      createServer: createStandaloneServer,
      connections: ['main'],
      server: {
        env: { APP_PUBLIC_ORIGIN: origin, APP_BASE_PATH: '/lite-test', ...env },
      },
      config: {
        appcenter: { enabled: appCenter },
        identity: {
          oidc: { enabled: requested },
        },
        auth: { secret: randomUUID() },
      },
    });
    cleanup(() => runtime.close());
    expect((await runtime.request('/healthz')).status).toBe(200);
    expect((await runtime.request('/identity/info')).status).toBe(401);
    expect(
      (await (await runtime.request('/authentication/signIn')).text()).includes(
        'toy666',
      ),
    ).toBe(enabled);
    const admin = await signIn(runtime, DEFAULT_ADMIN_CREDENTIALS);
    const info = await admin.fetch('/identity/info');
    expect(info.status).toBe(200);
    const { data } = await info.json();
    expect(data).toMatchObject({
      enabled,
      redirectUri: origin + '/lite-test/api/auth/callback/toy666',
      issuer: 'https://mail.toy666.me',
      systemAdmins: 'zia@toy666.me',
      appCenterWarning: appCenter && !enabled,
    });
    expect(data.missing).toHaveLength(missing);
    expect(JSON.stringify(data)).not.toContain(secret);
    expect(JSON.stringify(data)).not.toContain('test-client');
  },
);
