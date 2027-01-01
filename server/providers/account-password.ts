import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { authenticationToken } from '@nocobase/app-plugin-authentication/server';
import {
  ApiError,
  apiErrorStatusFromHttp,
  defineHttpMiddleware,
} from '@nocobase/app-server/router';
import { isAPIError } from 'better-auth/api';
import type { Context } from 'hono';

const sessionEndpoint = 'GET /api/auth/get-session';
const allowed = new Set([
  'GET /api/appVersion',
  'POST /api/auth/change-password',
  'POST /api/auth/sign-out',
]);

export const accountPasswordMiddleware = defineHttpMiddleware<Application>({
  name: 'account-password',
  register(router, app) {
    if (!app.container.has(authenticationToken)) return;
    const auth = app.container.resolve(authenticationToken);
    const connection = app.container.resolve(databaseManagerToken).connection();
    const requiresChange = async (userId: string) => {
      const row = await connection.query
        .selectFrom('user')
        .select('mustChangePassword')
        .where('id', '=', userId)
        .executeTakeFirst();
      return row?.mustChangePassword === true;
    };

    router.use('*', async (context: Context, next) => {
      // The application mount strips its public base path before dispatching.
      const endpoint = `${context.req.method} ${new URL(context.req.url).pathname}`;
      if (
        new URL(context.req.url).pathname.startsWith('/api/appcenter/') ||
        allowed.has(endpoint)
      )
        return next();
      if (endpoint === sessionEndpoint) {
        await next();
        if (!context.res.ok) return;
        // The session store may hold a user snapshot from before the password changed.
        const data = (await context.res.clone().json()) as {
          user?: { id: string; mustChangePassword?: boolean };
        } | null;
        if (data?.user) {
          data.user.mustChangePassword = await requiresChange(data.user.id);
          const headers = new Headers(context.res.headers);
          headers.delete('content-length');
          context.res = Response.json(data, { headers });
        }
        return;
      }
      let session;
      try {
        session = await auth.prepareHttpSession(context);
      } catch (error) {
        if (!isAPIError(error)) throw error;
        throw new ApiError({
          status: apiErrorStatusFromHttp(error.statusCode),
          reason: error.body?.code ?? 'AUTHENTICATION_FAILED',
          domain: 'authentication',
          message: error.message,
          cause: error,
        });
      }
      if (session?.user.mustChangePassword === true) {
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'PASSWORD_CHANGE_REQUIRED',
          message: 'Change your password before continuing.',
          domain: 'account-password',
        });
      }
      await next();
    });
  },
});
