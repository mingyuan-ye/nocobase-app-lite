import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Application } from '@nocobase/app-server/application';
import {
  dataResponse,
  defineApiRoutes,
  describeRoute,
} from '@nocobase/app-server/router';
import { Hono } from 'hono';
import { z } from 'zod';

async function readVersion(root: string): Promise<string | null> {
  // Match the SPA's manifest lookup in standalone builds and embedded archives.
  for (const manifest of ['package.json', 'dist/package.json']) {
    try {
      const value: unknown = JSON.parse(
        await readFile(path.join(root, manifest), 'utf8'),
      );
      const result = z
        .object({ version: z.string().trim().min(1) })
        .safeParse(value);
      return result.success ? result.data.version : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return null;
}

export const appVersionRoutes = defineApiRoutes<Application>(async (app) => {
  const version = await readVersion(app.paths.rootDir);
  const router = new Hono();
  router.get(
    '/appVersion',
    describeRoute({
      tags: ['App'],
      summary: 'Read the running application version',
      operationId: 'getAppVersion',
      security: [],
      'x-agent-read-opt-out': 'Used by the browser to detect new releases.',
      responses: { '200': dataResponse(z.string().nullable()) },
    }),
    (context) =>
      context.json({ data: version }, 200, { 'Cache-Control': 'no-store' }),
  );
  return router;
});
