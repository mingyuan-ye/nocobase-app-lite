import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';

import manifest from '../../package.json' with { type: 'json' };
import { createStandaloneServer } from '../../server/standalone.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('serves only the public version without caching and documents the endpoint', async ({
  request,
  testApp,
}) => {
  const response = await request('/appVersion');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ data: manifest.version });

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const spec = await admin.fetch('/swagger');
  expect(spec.status).toBe(200);
  expect(await spec.json()).toMatchObject({
    paths: {
      '/api/appVersion': {
        get: { operationId: 'getAppVersion', security: [] },
      },
    },
  });
});
