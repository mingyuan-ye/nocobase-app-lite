import { defineMigration, type MigrationDefinition } from '@nocobase/db';

const migration: MigrationDefinition = defineMigration({
  name: '202701010002_appcenter_history',
  async up({ builder }) {
    await builder.alterField('appCenterAudit', 'occurredAt', {
      type: 'datetimeTz',
    });
    await builder.createCollection('appCenterLogins', (table) => {
      table.string('userId').primary();
      table.datetimeTz('lastLoginAt').notNull();
      table.index('lastLoginAt');
    });
  },
  async down({ builder }) {
    await builder.dropCollection('appCenterLogins');
    await builder.alterField('appCenterAudit', 'occurredAt', {
      type: 'datetime',
    });
  },
});
export default migration;
