import { defineMigration, type MigrationDefinition } from '@nocobase/db';

const migration: MigrationDefinition = defineMigration({
  name: '202612310001_identity_invitations',
  async up({ builder }) {
    await builder.createCollection('identityInvitations', (table) => {
      table.string('id', { length: 36 }).primary();
      table.string('email', { length: 320 }).notNull();
      table.unique('email', { name: 'uq_identity_invitation_email' });
      table.json('roles').notNull();
      table.text('note').nullable();
      table.string('createdBy').notNull();
      table.datetime('createdAt').notNull();
      table.datetime('expiresAt').nullable();
      table.datetime('consumedAt').nullable();
      table.string('consumedUserId').nullable();
    });
    await builder.alterCollection('account', (table) => {
      table.string('pendingEmail', { length: 320 }).nullable();
      table.json('oidcAdminRoles').nullable();
    });
    await builder.alterCollection('user', (table) => {
      table.datetime('verificationRevokedAt').nullable();
      table.integer('verificationEpoch').notNull().defaultTo(0);
    });
    await builder.alterCollection('deviceCode', (table) => {
      table.integer('verificationEpoch').nullable();
    });
  },
  async down({ builder }) {
    await builder.dropField('deviceCode', 'verificationEpoch');
    await builder.dropField('user', 'verificationEpoch');
    await builder.dropField('user', 'verificationRevokedAt');
    await builder.dropField('account', 'oidcAdminRoles');
    await builder.dropField('account', 'pendingEmail');
    await builder.dropCollection('identityInvitations');
  },
});
export default migration;
