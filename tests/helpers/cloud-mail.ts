import { createHash, randomUUID } from 'node:crypto';
import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect, vi } from 'vitest';
import { createStandaloneServer } from '../../server/standalone.js';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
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

export {
  origin,
  issuer,
  clientId,
  secret,
  cloudMailTest,
  rolesForTest,
  post,
  cookie,
  type RequestApp,
  approveDevice,
  mockProvider,
};
