import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { requireSignInSession } from '@nocobase/app-plugin-users/server/route-kit';
import type { AuthEnv } from '@nocobase/app-plugin-authentication';
import { expect, vi } from 'vitest';
import type {
  AppWebSocket,
  AppWebSocketReadyState,
} from '@nocobase/app-websocket';
import { realtimeServiceToken } from '@nocobase/app-server/realtime';
import { authenticationToken } from '@nocobase/app-plugin-authentication/server';
import { AUTHORIZATION_PERMISSIONS_CHANGED_TOPIC } from '@nocobase/app-plugin-authorization/client';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
  type SignInCredentials,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import migration from '../../database/main/migrations/202612080001_add_must_change_password.js';
import { createStandaloneServer } from '../../server/standalone.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: {
      secret: 'test-auth-secret-at-least-32-characters',
      emailAndPassword: { disableSignUp: false },
      session: { expiresIn: 3600, updateAge: 60 },
    },
  },
});

const temporary = 'temporary-password';
const changed = 'changed-password';

function post(body: unknown) {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify(body),
  };
}

function account(username: string, password = temporary) {
  return {
    username,
    name: username,
    email: `${username}@example.test`,
    password,
  };
}

async function idOf(response: Response) {
  expect(response.status).toBe(201);
  const result = (await response.json()) as { data: { id: string } };
  return result.data.id;
}

async function statusOf(response: Response) {
  const result = (await response.json()) as {
    user?: { mustChangePassword: boolean };
    code?: string;
    error?: { reason: string };
  } | null;
  return result;
}

test('preferences reject a key-backed identity and allow an independent sign-in session', async () => {
  const router = new Hono<AuthEnv>();
  const token = randomUUID();
  router.use(async (context, next) => {
    context.set('auth', { session: { token } } as AuthEnv['Variables']['auth']);
    await next();
  });
  router.get('/', requireSignInSession(), (context) => context.body(null, 204));
  const denied = await router.request('/', { headers: { 'x-api-key': token } });
  expect(denied.status).toBe(403);
  expect(await denied.json()).toMatchObject({
    error: { reason: 'API_KEY_SESSION_FORBIDDEN' },
  });
  const custom = await router.request('/', {
    headers: { 'x-api-key': randomUUID(), 'x-project-key': token },
  });
  expect(custom.status).toBe(403);
  expect(await custom.json()).toMatchObject({
    error: { reason: 'API_KEY_SESSION_FORBIDDEN' },
  });
  expect((await router.request('/')).status).toBe(204);
  expect(
    (await router.request('/', { headers: { 'x-api-key': randomUUID() } }))
      .status,
  ).toBe(204);
});

test('enforces the exact password gate while preserving the three session routes', async ({
  testApp,
  request,
}) => {
  expect(
    (
      await request(
        '/auth/change-password',
        post({ currentPassword: temporary, newPassword: changed }),
      )
    ).status,
  ).toBe(401);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(await statusOf(await admin.fetch('/auth/get-session'))).toMatchObject({
    user: { mustChangePassword: false },
  });
  expect((await admin.fetch('/users')).status).toBe(200);
  await idOf(await admin.fetch('/users', post(account('firstlogin'))));
  let user = await signIn(testApp, account('firstlogin'));

  for (const path of ['/users', '/healthz', '/swagger', '/auth/get-session/']) {
    const response = await user.fetch(path);
    expect(response.status).toBe(403);
    expect(await statusOf(response)).toMatchObject({
      error: { reason: 'PASSWORD_CHANGE_REQUIRED' },
    });
  }
  expect((await user.fetch('/auth/get-session', post({}))).status).toBe(403);
  expect(await statusOf(await user.fetch('/auth/get-session'))).toMatchObject({
    user: { mustChangePassword: true },
  });
  expect((await user.fetch('/auth/sign-out', post({}))).status).toBe(200);
  expect(await statusOf(await user.fetch('/auth/get-session'))).toBeNull();
  user = await signIn(testApp, account('firstlogin'));

  for (const [currentPassword, newPassword, code] of [
    [temporary, temporary, 'PASSWORD_UNCHANGED'],
    [temporary, '1234567', 'PASSWORD_TOO_SHORT'],
    [temporary, 'x'.repeat(129), 'PASSWORD_TOO_LONG'],
    ['incorrect-password', changed, 'INVALID_PASSWORD'],
    ['incorrect-password', temporary, 'INVALID_PASSWORD'],
  ]) {
    const response = await user.fetch(
      '/auth/change-password',
      post({ currentPassword, newPassword }),
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await statusOf(response)).toMatchObject({ code });
    expect(await statusOf(await user.fetch('/auth/get-session'))).toMatchObject(
      {
        user: { mustChangePassword: true },
      },
    );
  }
  const response = await user.fetch(
    '/auth/change-password',
    post({ currentPassword: temporary, newPassword: 'x'.repeat(128) }),
  );
  expect(response.status).toBe(200);
  expect(await statusOf(await user.fetch('/auth/get-session'))).toMatchObject({
    user: { mustChangePassword: false },
  });
  expect((await user.fetch('/healthz')).status).toBe(200);
  await signIn(testApp, account('firstlogin', 'x'.repeat(128)));
});

test('authorizes reset independently and revokes the old session on success', async ({
  app,
  request,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const register = async (credentials: ReturnType<typeof account>) => {
    expect(
      (await request('/auth/sign-up/email', post(credentials))).status,
    ).toBe(200);
    return signIn(testApp, credentials);
  };
  const subject = await register(account('resetsubject'));
  const operator = await register(account('resetoperator'));
  const path = `/users/${subject.user.id}/resetPassword`;
  expect((await request(path, post({ password: changed }))).status).toBe(401);

  const sets = app.container.resolve(authorizationToken).permissionSets;
  const resource = { type: 'resource', id: 'users' };
  const policy = { type: 'composite', scopes: { user: 'allRecords' } } as const;
  await sets.create({
    key: 'password-operator',
    grants: [{ resource, actions: [{ action: 'view', policy }] }],
  });
  await sets.assign({
    id: randomUUID(),
    subject: { type: 'user', id: operator.user.id },
    permissionSet: 'password-operator',
  });
  expect((await operator.fetch(path, post({ password: changed }))).status).toBe(
    403,
  );
  await sets.update('password-operator', {
    key: 'password-operator',
    grants: [
      {
        resource,
        actions: [
          { action: 'view', policy },
          { action: 'resetPassword', policy },
        ],
      },
    ],
  });
  for (const [password, reason] of [
    [temporary, 'PASSWORD_UNCHANGED'],
    ['short', 'PASSWORD_TOO_SHORT'],
    ['x'.repeat(129), 'PASSWORD_TOO_LONG'],
  ]) {
    const response = await operator.fetch(path, post({ password }));
    expect(response.status).toBe(400);
    expect(await statusOf(response)).toMatchObject({ error: { reason } });
    expect(
      await statusOf(await subject.fetch('/auth/get-session')),
    ).toMatchObject({
      user: { mustChangePassword: false },
    });
  }
  expect(
    (await operator.fetch(path, post({ password: 'a'.repeat(8) }))).ok,
  ).toBe(true);
  expect(await statusOf(await subject.fetch('/auth/get-session'))).toBeNull();
  const next = await signIn(testApp, account('resetsubject', 'a'.repeat(8)));
  expect(await statusOf(await next.fetch('/auth/get-session'))).toMatchObject({
    user: { mustChangePassword: true },
  });
  expect((await admin.fetch('/users')).status).toBe(200);
});

test('serializes a reset with a self-service change', async ({ testApp }) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const credentials = account('parallelaccount');
  const id = await idOf(await admin.fetch('/users', post(credentials)));
  const session = await signIn(testApp, credentials);
  const [reset, change] = await Promise.all([
    admin.fetch(
      `/users/${id}/resetPassword`,
      post({ password: 'last-reset-password' }),
    ),
    session.fetch(
      '/auth/change-password',
      post({
        currentPassword: temporary,
        newPassword: changed,
      }),
    ),
  ]);
  expect(reset.ok).toBe(true);
  expect([200, 400, 401]).toContain(change.status);
  const nextCredentials: SignInCredentials = {
    username: credentials.username,
    password: 'last-reset-password',
  };
  const next = await signIn(testApp, nextCredentials);
  expect(await statusOf(await next.fetch('/auth/get-session'))).toMatchObject({
    user: { mustChangePassword: true },
  });
});

test('the migration reverses just the marker and defaults preexisting accounts to false', async ({
  database,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const context = { builder: database.builder() };
  await migration.down!(
    context as Parameters<NonNullable<typeof migration.down>>[0],
  );
  const collection = await context.builder.getCollection('user');
  expect(collection).toBeDefined();
  expect(collection?.fields?.map(({ name }) => name)).not.toContain(
    'mustChangePassword',
  );
  await migration.up(context as Parameters<typeof migration.up>[0]);
  expect(await statusOf(await admin.fetch('/auth/get-session'))).toMatchObject({
    user: { mustChangePassword: false },
  });
});

test('shares one HTTP authentication result and keeps renewal and revocation semantics', async ({
  app,
  connection,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const readExpiry = async () =>
    (
      await connection.query
        .selectFrom('session')
        .select('expiresAt')
        .where('userId', '=', admin.user.id)
        .orderBy('createdAt', 'desc')
        .executeTakeFirstOrThrow()
    ).expiresAt;
  const original = await readExpiry();
  const auth = app.container.resolve(authenticationToken);
  const getSession = vi.spyOn(auth, 'getSession');
  try {
    vi.setSystemTime(Date.now() + 120_000);
    expect((await admin.fetch('/swagger')).status).toBe(200);
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(getSession).toHaveBeenCalledWith(expect.any(Headers), {
      disableRefresh: true,
      disableCookieCache: true,
    });
    expect(await readExpiry()).toEqual(original);

    for (const route of ['/users', '/authorization/permissionSets']) {
      const before = await readExpiry();
      getSession.mockClear();
      vi.setSystemTime(Date.now() + 120_000);
      expect((await admin.fetch(route)).status).toBe(200);
      expect(getSession).toHaveBeenCalledTimes(1);
      expect(getSession).toHaveBeenCalledWith(expect.any(Headers), {
        disableRefresh: false,
        disableCookieCache: true,
      });
      expect(await readExpiry()).not.toEqual(before);
    }
    expect((await admin.fetch('/auth/sign-out', post({}))).status).toBe(200);
    expect((await admin.fetch('/users')).status).toBe(401);
  } finally {
    vi.useRealTimers();
    getSession.mockRestore();
  }
});

test('a request refused for a pending password change does not renew the session', async ({
  app,
  connection,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const credentials = account('pendingrenewal');
  const userId = await idOf(await admin.fetch('/users', post(credentials)));
  const user = await signIn(testApp, credentials);
  const readExpiry = async () =>
    (
      await connection.query
        .selectFrom('session')
        .select('expiresAt')
        .where('userId', '=', userId)
        .executeTakeFirstOrThrow()
    ).expiresAt;
  const original = await readExpiry();
  const getSession = vi.spyOn(
    app.container.resolve(authenticationToken),
    'getSession',
  );
  try {
    // Cross updateAge (60 seconds) while staying inside the session lifetime.
    vi.setSystemTime(Date.now() + 120_000);
    const response = await user.fetch('/users');
    expect(response.status).toBe(403);
    expect(await statusOf(response)).toMatchObject({
      error: { reason: 'PASSWORD_CHANGE_REQUIRED' },
    });
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(await readExpiry()).toEqual(original);
  } finally {
    vi.useRealTimers();
    getSession.mockRestore();
  }
});

test('Realtime denies pending accounts on connect and rechecks an existing identity', async ({
  app,
  connection,
  testApp,
}) => {
  const credentials = account('realtimeaccount');
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const userId = await idOf(await admin.fetch('/users', post(credentials)));
  const user = await signIn(testApp, credentials);

  async function connect() {
    const messages: unknown[] = [];
    const close = vi.fn();
    const ws: AppWebSocket = {
      url: new URL('ws://localhost/ws'),
      protocol: null,
      readyState: 1 as AppWebSocketReadyState,
      send: (data) => messages.push(JSON.parse(String(data)) as unknown),
      close,
    };
    const events = await app.websocket?.(
      new Request('http://localhost/ws', {
        headers: { cookie: user.cookie, origin: 'http://localhost' },
      }),
    );
    if (!events || events instanceof Response)
      throw new Error('Realtime upgrade was refused');
    await events.onOpen?.(new Event('open'), ws);
    return {
      messages,
      close,
      subscribe: (id: string) =>
        events.onMessage?.(
          new MessageEvent('message', {
            data: JSON.stringify({
              type: 'subscribe',
              id,
              topic: AUTHORIZATION_PERMISSIONS_CHANGED_TOPIC,
            }),
          }),
          ws,
        ),
      disconnect: () => events.onClose?.(new CloseEvent('close'), ws),
    };
  }

  const pending = await connect();
  try {
    await pending.subscribe('pending');
    expect(pending.messages).toContainEqual(
      expect.objectContaining({
        type: 'error',
        code: 'AUTHENTICATION_REQUIRED',
      }),
    );
  } finally {
    await pending.disconnect();
  }

  expect(
    (
      await user.fetch(
        '/auth/change-password',
        post({
          currentPassword: temporary,
          newPassword: changed,
        }),
      )
    ).status,
  ).toBe(200);

  const active = await connect();
  try {
    await active.subscribe('active');
    expect(active.messages).toContainEqual(
      expect.objectContaining({
        type: 'subscribed',
        topic: AUTHORIZATION_PERMISSIONS_CHANGED_TOPIC,
      }),
    );
    // Keep the session alive to prove that the next authorization rechecks the account itself.
    await connection.query
      .updateTable('user')
      .set({ mustChangePassword: true })
      .where('id', '=', userId)
      .execute();
    const realtime = app.container.resolve(realtimeServiceToken);
    await realtime.publish(
      AUTHORIZATION_PERMISSIONS_CHANGED_TOPIC,
      { changed: true },
      { userId },
    );
    await realtime.flush();
    expect(active.close).toHaveBeenCalledWith(1008, 'account session expired');
    expect(active.messages).not.toContainEqual(
      expect.objectContaining({ type: 'event' }),
    );
  } finally {
    await active.disconnect();
  }
});
