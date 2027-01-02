import { randomUUID } from 'node:crypto';
import type { Application } from '@nocobase/app-server/application';
import { ApiError } from '@nocobase/app-server/router';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection } from '@nocobase/db';
import { z } from 'zod';
import {
  normalizedEmail,
  parseRoles,
  rolesSchema,
  type IdentitySettings,
} from '../identity-oidc/settings.js';
import { lockMailbox } from '../identity-oidc/mailbox.js';
import { lockAccess } from '../identity-oidc/access.js';
import { record, snapshot } from './audit.js';

export const grantBody = z.strictObject({
  roles: rolesSchema,
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
});

export function invalid(): never {
  throw new ApiError({
    domain: 'appcenter',
    status: 'INVALID_ARGUMENT',
    httpStatus: 422,
    reason: 'INVALID_GRANT',
    message: 'Invalid grant.',
  });
}

export function rolePolicy(app: Application) {
  const oidc = app.config.get<IdentitySettings['oidc']>('identity.oidc')!;
  const allowed = app.config.get<string[]>('appcenter.assignableRoles') ?? [];
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const sensitive = (key: string) =>
    key === 'root' ||
    oidc.adminRoles.includes(key) ||
    !!sets.protection(key)?.unrestricted;
  const assignable = (key: string) =>
    !sensitive(key) &&
    !sets.protection(key)?.hidden &&
    (!allowed.length || allowed.includes(key));
  return { sensitive, assignable, oidc, sets };
}

export async function changeAccess(
  app: Application,
  tx: DatabaseConnection,
  action: 'grant' | 'revoke' | 'enable' | 'revokeSessions',
  rawEmail: string,
  body?: unknown,
) {
  const { sensitive, assignable, oidc, sets } = rolePolicy(app);
  const email = normalizedEmail(rawEmail);
  if (!email || email.split('@')[1] !== oidc.allowedEmailDomain.toLowerCase())
    invalid();
  const roles = sets.withTransaction(tx);
  const { query } = tx;
  await lockMailbox(tx, email);
  const matches = await query
    .selectFrom('user')
    .select(['id', 'kind', 'deletedAt'])
    .where((eb) => eb(eb.fn.lower('email'), '=', email))
    .execute();
  const user = matches[0];
  const id = user ? String(user.id) : null;
  const log = async (before: object | null, after: object) => {
    await record(tx, {
      actor: 'appcenter',
      action,
      target: email,
      status: 200,
      before,
      after,
    });
    return after;
  };
  let lastAssignment: string | undefined;
  if (id) {
    const bound = await query
      .selectFrom('account')
      .where('userId', '=', id)
      .where('providerId', '=', 'toy666')
      .where('pendingEmail', 'is', null)
      .exists();
    if (
      matches.length !== 1 ||
      user.kind !== 'person' ||
      user.deletedAt ||
      !bound
    )
      return log(null, { email, conflict: 'unbound-local-account' });
    lastAssignment = await lockAccess(app.container, tx, id);
  }
  const before = id ? await snapshot(tx, id) : null;
  if (id && (!before || normalizedEmail(before.email) !== email)) invalid();
  const lastRootProtected =
    action === 'revoke' &&
    lastAssignment === 'root' &&
    !!before &&
    !before.disabled &&
    before.roles.includes('root');
  if (
    before &&
    action !== 'revokeSessions' &&
    !lastRootProtected &&
    (before.roles.some(sensitive) || (action === 'revoke' && lastAssignment))
  )
    invalid();
  const invitation = await query
    .selectFrom('identityInvitations')
    .select(['id', 'roles', 'expiresAt', 'consumedAt'])
    .where('email', '=', email)
    .executeTakeFirst();
  const pending =
    invitation && !invitation.consumedAt
      ? {
          email,
          roles: parseRoles(invitation.roles),
          expiresAt: invitation.expiresAt,
        }
      : null;
  if (action === 'grant') {
    const input = grantBody.safeParse(body);
    if (!input.success) invalid();
    const desired = [...new Set(input.data.roles)];
    const expiresAt = input.data.expiresAt
      ? new Date(input.data.expiresAt)
      : null;
    const valid = new Set((await roles.list()).map((role) => role.key));
    if (
      (expiresAt && expiresAt <= new Date()) ||
      sensitive('member') ||
      !desired.every((key) => assignable(key) && valid.has(key)) ||
      pending?.roles.some(sensitive)
    )
      invalid();
    if (!id) {
      const values = {
        roles: desired,
        expiresAt,
        createdBy: 'appcenter',
        consumedAt: null,
        consumedUserId: null,
      };
      if (invitation) {
        await query
          .updateTable('identityInvitations')
          .set(values)
          .where('id', '=', invitation.id)
          .execute();
      } else {
        await query
          .insertInto('identityInvitations')
          .values({ ...values, email, id: randomUUID(), createdAt: new Date() })
          .execute();
      }
      return log(pending, {
        email,
        roles: desired,
        expiresAt,
        consumedAt: null,
      });
    }
    const keys = [...new Set(['member', ...desired])];
    await roles.replaceSubjectAssignments({
      subject: { type: 'user', id },
      managedPermissionSets: [...new Set([...before!.roles, ...keys])].filter(
        (key) => !sensitive(key),
      ),
      permissionSets: keys,
    });
    return log(before, (await snapshot(tx, id))!);
  }
  if (action === 'revoke' && pending && !lastRootProtected) {
    if (pending.roles.some(sensitive)) invalid();
    await query
      .deleteFrom('identityInvitations')
      .where('email', '=', email)
      .where('consumedAt', 'is', null)
      .execute();
  }
  if (!id) {
    if (action === 'revoke') return log(pending, { email, revoked: true });
    throw new ApiError({
      status: 'NOT_FOUND',
      domain: 'appcenter',
      reason: 'USER_NOT_FOUND',
      message: 'User not found.',
    });
  }
  const users = app.container
    .resolve(userAdministrationServiceToken)
    .withConnection(tx);
  if (action === 'enable') {
    if (before!.disabled) await users.enable(id, 'person');
    return log(before, (await snapshot(tx, id))!);
  }
  // 已批准但尚未兑换的设备码也必须失效，重新启用账号不能复活旧授权。
  await tx.repository('user').updateOne({
    filter: { id },
    values: { verificationEpoch: { increment: 1 } },
  });
  await query.deleteFrom('deviceCode').where('userId', '=', id).execute();
  if (action === 'revoke' && !lastRootProtected && !before!.disabled)
    await users.disable(id, 'person');
  else await users.revokeSessions(id, 'person');
  return log(before, {
    ...(await snapshot(tx, id)),
    sessionsRevoked: true,
    lastRootProtected,
  });
}
