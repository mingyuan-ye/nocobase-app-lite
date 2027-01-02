import {
  defineMigration,
  type MigrationDefinition,
  type MigrationContext,
} from '@nocobase/db';
import type { Knex } from 'knex';

// 旧 datetime 记录的是应用本地时间。PostgreSQL 改列类型时使用当前事务时区，
// 必须在丢失原来的钟面时间前完成转换，不能依赖数据库服务器的默认时区。
async function useAppTimeZone(connection: MigrationContext['connection']) {
  if (connection.dialect !== 'postgres') return;
  const client = await connection.client<Knex>();
  await client.raw("select set_config('TimeZone', ?, true)", [
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  ]);
}

const migration: MigrationDefinition = defineMigration({
  name: '202701010002_appcenter_history',
  async up({ builder, connection }) {
    await useAppTimeZone(connection);
    await builder.alterField('appCenterAudit', 'occurredAt', {
      type: 'datetimeTz',
    });
    await builder.createCollection('appCenterLogins', (table) => {
      table.string('userId').primary();
      table.datetimeTz('lastLoginAt').notNull();
      table.index('lastLoginAt');
    });
  },
  async down({ builder, connection }) {
    await useAppTimeZone(connection);
    await builder.dropCollection('appCenterLogins');
    await builder.alterField('appCenterAudit', 'occurredAt', {
      type: 'datetime',
    });
  },
});
export default migration;
