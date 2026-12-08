import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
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
  const resource = { type: 'user', id: '*' };
  await sets.create({
    key: 'password-operator',
    grants: [{ resource, actions: [{ action: 'read' }] }],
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
      { resource, actions: [{ action: 'read' }, { action: 'reset-password' }] },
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
