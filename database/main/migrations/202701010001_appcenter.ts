import { defineMigration, type MigrationDefinition } from '@nocobase/db';

const migration: MigrationDefinition = defineMigration({
  name: '202701010001_appcenter',
  async up({ builder }) {
    await builder.createCollection('appCenterAudit', (table) => {
      table.increments('id');
      table.datetime('occurredAt').notNull();
      table.string('actor').notNull();
      table.string('action').notNull();
      table.string('target', { length: 320 }).nullable();
      table.integer('status').notNull();
      table.json('before').nullable();
      table.json('after').nullable();
      table.index('occurredAt');
      table.index(['actor', 'id']);
    });
    // 本地缓存、重启或缓存淘汰时，唯一键仍保护整个部署的重放窗口。
    await builder.createCollection('appCenterNonces', (table) => {
      table.string('digest', { length: 64 }).primary();
      table.datetime('expiresAt').notNull();
      table.index('expiresAt');
    });
  },
  async down({ builder }) {
    await builder.dropCollection('appCenterNonces');
    await builder.dropCollection('appCenterAudit');
  },
});
export default migration;
