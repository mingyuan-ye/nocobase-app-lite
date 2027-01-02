import type { AppPluginApplication } from '@nocobase/app-server/plugins';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { PermissionSetLastAssignmentError } from '@nocobase/authorization';
import type { DatabaseConnection } from '@nocobase/db';
import { lockUserForAdministration } from '@nocobase/app-plugin-authentication/server';

// 与平台删除用户的顺序一致。先由授权服务锁定受保护角色，再锁用户。
// 最后一个有效分配只阻止移除，不能阻止编辑资料、启用或单独注销。
export async function lockAccess(
  container: AppPluginApplication['container'],
  tx: DatabaseConnection,
  id: string,
) {
  const sets = container
    .resolve(authorizationToken)
    .permissionSets.withTransaction(tx);
  let lastAssignment: string | undefined;
  try {
    await sets.assertSubjectRemovable({ type: 'user', id });
  } catch (error) {
    if (!(error instanceof PermissionSetLastAssignmentError)) throw error;
    lastAssignment = error.key;
  }
  await lockUserForAdministration(tx, id);
  return lastAssignment;
}
