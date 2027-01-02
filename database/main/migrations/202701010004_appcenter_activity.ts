import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

const migration: MigrationDefinition = defineMigration({
  name: '202701010004_appcenter_activity',
  async up({ builder, connection }) {
    await builder.alterCollection('appCenterLogins', (table) => {
      table.datetimeTz('lastActiveAt').nullable();
    });

    // 已登出或被撤销的账号仍保留登录历史。有效会话的最近续期可以更晚。
    const client = await connection.client<Knex>();
    await client.raw('update app_center_logins set last_active_at = last_login_at');
    const postgres = connection.dialect === 'postgres';
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const sessions = postgres
      ? `select user_id, max(updated_at) at time zone ? as active_at
         from session where expires_at > current_timestamp at time zone ?`
      : `select user_id, strftime('%Y-%m-%dT%H:%M:%fZ', max(updated_at), 'utc') as active_at
         from session where expires_at > strftime('%Y-%m-%dT%H:%M:%f', 'now', 'localtime')`;
    await client.raw(
      `update app_center_logins set last_active_at = recent.active_at
       from (${sessions} group by user_id) as recent
       where app_center_logins.user_id = recent.user_id
         and app_center_logins.last_active_at < recent.active_at`,
      postgres ? [zone, zone] : [],
    );
    await builder.alterField('appCenterLogins', 'lastActiveAt', {
      type: 'datetimeTz',
      nullable: false,
    });
    await builder.alterCollection('appCenterLogins', (table) => {
      table.index('lastActiveAt', { name: 'idx_app_center_last_active' });
    });
  },
  async down({ builder }) {
    await builder.dropIndex('appCenterLogins', 'idx_app_center_last_active');
    await builder.dropField('appCenterLogins', 'lastActiveAt');
  },
});

export default migration;
