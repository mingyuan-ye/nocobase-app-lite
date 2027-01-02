import type { Application } from '@nocobase/app-server/application';
import {
  dataResponse,
  defineApiRoutes,
  describeRoute,
} from '@nocobase/app-server/router';
import { Hono } from 'hono';
import { z } from 'zod';

export function runningVersion(app: Application) {
  return (
    app.config
      .get<string>('app.version')
      ?.trim()
      .replace(/^v(?=\d)/u, '') || null
  );
}
export const appVersionRoutes = defineApiRoutes<Application>(async (app) => {
  const version = runningVersion(app);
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
