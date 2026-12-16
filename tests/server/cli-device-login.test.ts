import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';
import { createStandaloneServer } from '../../server/standalone.js';

vi.mock(import('../../package.json'), async (importOriginal) => {
  const { default: manifest } = await importOriginal();
  return {
    default: {
      ...manifest,
      nocobase: {
        ...manifest.nocobase,
        cli: { ...manifest.nocobase.cli, auth: { clientId: 'custom-cli' } },
      },
    },
  };
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('device login accepts the configured and default CLI clients only', async ({
  request,
}) => {
  const issueCode = (clientId: string) =>
    request('/auth/device/code', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
      },
      body: JSON.stringify({ client_id: clientId }),
    });

  for (const client of ['custom-cli', 'nocobase-cli']) {
    const response = await issueCode(client);
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty('device_code');
  }
  const denied = await issueCode('unlisted-cli');
  expect(denied.status).toBe(400);
  expect(await denied.json()).toMatchObject({ error: 'invalid_client' });
});
