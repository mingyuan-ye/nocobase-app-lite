import type { AppPluginApplication } from '@nocobase/app-server/plugins';
import type { DatabaseConnection } from '@nocobase/db';
import { lockAccess } from '../identity-oidc/access.js';

export async function record(
  tx: DatabaseConnection,
  event: {
    actor: string;
    action: string;
    target?: string;
    status: number;
    before?: object | null;
    after?: object | null;
  },
) {
  await tx.query
    .insertInto('appCenterAudit')
    .values({
      ...event,
      occurredAt: new Date(),
    })
    .execute();
}

export async function snapshot(tx: DatabaseConnection, id: string) {
  const user = await tx.query
    .selectFrom('user')
    .select(['email', 'disabledAt'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!user) return null;
  const roles = await tx.query
    .selectFrom('authorizationPermissionSetAssignments')
    .where('subjectType', '=', 'user')
    .where('subjectId', '=', id)
    .orderBy('permissionSetKey', 'asc')
    .pluck<string>('permissionSetKey');
  return {
    id,
    email: String(user.email),
    disabled: user.disabledAt != null,
    roles,
  };
}

// 由原路由完成权限、收据和目标范围校验，在同一个事务里只记录权限状态。
export async function auditUserChange<T>(
  container: AppPluginApplication['container'],
  tx: DatabaseConnection,
  actor: string,
  id: string,
  action: string,
  execute: () => Promise<T>,
) {
  await lockAccess(container, tx, id);
  const before = await snapshot(tx, id);
  const result = await execute();
  const after = await snapshot(tx, id);
  if (
    before &&
    after &&
    (before.disabled !== after.disabled ||
      JSON.stringify(before.roles) !== JSON.stringify(after.roles))
  ) {
    await record(tx, { actor, action, target: id, status: 200, before, after });
  }
  return result;
}
