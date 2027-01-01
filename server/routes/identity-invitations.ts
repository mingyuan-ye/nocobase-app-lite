import { connectorStatus } from '../modules/appcenter-connector/status.js';
import { identityInfo } from '../modules/identity-oidc/status.js';
import { randomUUID } from 'node:crypto';
import {
  authenticationToken,
  type AuthEnv,
} from '@nocobase/app-plugin-authentication/server';
import {
  authorizationToken,
  type AuthorizationEnv,
} from '@nocobase/app-plugin-authorization/server';
import { actionAccess } from '@nocobase/authorization/core';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponses,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  executeIdempotentMutation,
} from '@nocobase/app-server/router';
import {
  databaseManagerToken,
  isUniqueConstraintViolation,
} from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  normalizedEmail,
  parseRoles,
  rolesSchema,
  type IdentitySettings,
} from '../modules/identity-oidc/settings.js';

const resource = 'identityInvitations';
const manage = actionAccess(resource, 'manage');
const input = z.strictObject({
  email: z.email().max(320),
  roles: rolesSchema,
  note: z.string().trim().max(500).optional(),
  expiresAt: z.iso.datetime().nullable().optional(),
});
const invitation = input.extend({
  id: z.string(),
  note: z.string().nullable(),
  createdAt: z.string(),
  createdBy: z.string(),
  consumedAt: z.string().nullable(),
  consumedUserId: z.string().nullable(),
});
const receipt = apiValidator(
  'header',
  z.object({ 'idempotency-key': z.string() }),
);
const mutationResponses = {
  '200': dataResponse(z.object({ id: z.string() })),
  ...apiErrorResponses,
};
type Env = AuthEnv & AuthorizationEnv;

export const identityInvitations = defineApiRoutes<Application>(async (app) => {
  const router = new Hono<Env>();
  const settings = app.config.get<IdentitySettings['oidc']>('identity.oidc');
  if (
    !app.container.has(authenticationToken) ||
    !app.container.has(authorizationToken)
  )
    return new Hono();
  const connection = app.container.resolve(databaseManagerToken).connection();
  const auth = app.container.resolve(authenticationToken);
  const authz = app.container.resolve(authorizationToken);
  router.get(
    '/identity/info',
    auth.required(),
    authz.guard(actionAccess('authentication.settings', 'read')),
    describeRoute({
      tags: ['Identity'],
      summary: 'Read company sign-in configuration without credentials',
      operationId: 'readIdentityInfo',
      'x-agent-read-opt-out': 'Includes system administrator addresses.',
      responses: {
        '200': dataResponse(
          z.object({
            enabled: z.boolean(),
            redirectUri: z.string(),
            issuer: z.string(),
            clientIdPrefix: z.string(),
            admission: z.string(),
            systemAdmins: z.string(),
            missing: z.array(z.string()),
            appCenterWarning: z.boolean(),
            connector: z.object({
              enabled: z.boolean(),
              connectorVersion: z.number(),
              secretWarning: z.boolean(),
              lastCalledAt: z.string().nullable(),
              lastStatus: z.number().nullable(),
            }),
          }),
        ),
        ...apiErrorResponses,
      },
    }),
    async (c) =>
      c.json(
        {
          data: {
            ...identityInfo(app.config, c.req.url),
            connector: await connectorStatus(app),
          },
        },
        200,
        {
          'Cache-Control': 'no-store',
        },
      ),
  );
  if (
    !settings ||
    !app.config.get('identity.oidc.active') ||
    settings.admission !== 'allowlist'
  )
    return new Hono().route('/', router);
  const allowed = (key: string) =>
    key !== 'root' && !settings.adminRoles.includes(key);
  const access = (c: Context<Env>, key: string) => ({
    connection,
    key,
    principal: app.appName + ':' + c.var.auth!.user.id,
    authorize: () => c.var.authz.require(manage),
    authorizeReplay: () => c.var.authz.require(manage),
  });
  router.get(
    '/identityInvitations',
    auth.required(),
    authz.guard(manage),
    describeRoute({
      tags: ['Identity'],
      summary: 'List email invitations and assignable roles',
      operationId: 'listIdentityInvitations',
      'x-agent-read-opt-out':
        'Contains employee email addresses and pending grants.',
      responses: {
        '200': dataResponse(
          z.object({ items: z.array(invitation), roles: z.array(z.string()) }),
        ),
        ...apiErrorResponses,
      },
    }),
    async (c) => {
      const rows = await connection.query
        .selectFrom(resource)
        .selectAll()
        .orderBy('createdAt', 'desc')
        .execute();
      const roles = (await authz.permissionSets.list())
        .map((role) => role.key)
        .filter(allowed);
      return c.json({
        data: {
          items: rows.map((row) => ({ ...row, roles: parseRoles(row.roles) })),
          roles,
        },
      });
    },
  );
  router.post(
    '/identityInvitations',
    auth.required(),
    authz.guard(manage),
    describeRoute({
      tags: ['Identity'],
      summary: 'Grant first sign-in by verified email',
      operationId: 'createIdentityInvitation',
      responses: mutationResponses,
    }),
    receipt,
    apiValidator('json', input),
    async (c) => {
      const body = c.req.valid('json');
      const result = await executeIdempotentMutation({
        ...access(c, c.req.valid('header')['idempotency-key']),
        operation: resource + '/create',
        input: body,
        execute: async (tx) => {
          const email = normalizedEmail(body.email);
          const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
          const createdAt = new Date();
          const available = (
            await authz.permissionSets.withTransaction(tx).list()
          ).map((role) => role.key);
          if (
            !email ||
            email.split('@')[1] !== settings.allowedEmailDomain.toLowerCase() ||
            (expiresAt && expiresAt <= createdAt) ||
            !body.roles.every(
              (role) => allowed(role) && available.includes(role),
            )
          )
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              domain: resource,
              reason: 'INVALID_INVITATION',
              message: 'Check email domain, expiry and roles.',
            });
          const id = randomUUID();
          try {
            await tx.repository(resource).createOne({
              values: {
                id,
                email,
                roles: [...new Set(body.roles)],
                note: body.note ?? null,
                expiresAt,
                createdAt,
                createdBy: c.var.auth!.user.id,
              },
            });
          } catch (error) {
            if (!isUniqueConstraintViolation(error)) throw error;
            throw new ApiError({
              status: 'ALREADY_EXISTS',
              domain: resource,
              reason: 'DUPLICATE_EMAIL',
              message: 'This email already has an invitation.',
            });
          }
          return { id };
        },
      });
      c.header('Idempotency-Replayed', String(result.replayed));
      return c.json({ data: result.data });
    },
  );
  router.delete(
    '/identityInvitations/:id',
    auth.required(),
    authz.guard(manage),
    describeRoute({
      tags: ['Identity'],
      summary: 'Revoke an invitation without modifying a user',
      operationId: 'revokeIdentityInvitation',
      responses: mutationResponses,
    }),
    receipt,
    apiValidator('param', z.object({ id: z.uuid() })),
    async (c) => {
      const { id } = c.req.valid('param');
      const result = await executeIdempotentMutation({
        ...access(c, c.req.valid('header')['idempotency-key']),
        operation: resource + '/' + id + '/revoke',
        input: { id },
        execute: async (tx) => {
          await tx.repository(resource).deleteOne({ filter: { id } });
          return { id };
        },
      });
      c.header('Idempotency-Replayed', String(result.replayed));
      return c.json({ data: result.data });
    },
  );
  return new Hono().route('/', router);
});
