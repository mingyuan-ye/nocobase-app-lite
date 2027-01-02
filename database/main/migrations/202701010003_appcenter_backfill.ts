import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

const migration: MigrationDefinition = defineMigration({
  name: '202701010003_appcenter_backfill',
  // 已经写入的登录历史与回填记录无法安全区分，不能在回滚时删除。
  irreversible: true,
  async up({ connection }) {
    const client = await connection.client<Knex>();
    const postgres = connection.dialect === 'postgres';
    if (!postgres) {
      // SQLite 改字段类型后仍保留原来的本地时间文本。与新记录统一到 UTC 毫秒。
      await client.raw(`
        update app_center_audit
        set occurred_at = strftime('%Y-%m-%dT%H:%M:%fZ', occurred_at, 'utc')
        where occurred_at not like '%Z'`);
    }

    // 会话的时间字段是本地 datetime。只回填有效会话，保留已经写入的较新登录。
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const sessions = postgres
      ? `select user_id, max(created_at) at time zone ?
         from session where expires_at > current_timestamp at time zone ?`
      : `select user_id, strftime('%Y-%m-%dT%H:%M:%fZ', max(created_at), 'utc')
         from session where expires_at > strftime('%Y-%m-%dT%H:%M:%f', 'now', 'localtime')`;
    await client.raw(
      `insert into app_center_logins (user_id, last_login_at)
       ${sessions} group by user_id
       on conflict (user_id) do update set last_login_at = excluded.last_login_at
       where app_center_logins.last_login_at < excluded.last_login_at`,
      postgres ? [zone, zone] : [],
    );
  },
});

export default migration;
