import { defineMigration, type MigrationDefinition } from '@nocobase/db';

const migration: MigrationDefinition = defineMigration({
  name: '202612080001_add_must_change_password',

  async up({ builder }) {
    await builder.alterCollection('user', (collection) => {
      collection.boolean('mustChangePassword').notNull().defaultTo(false);
    });
  },

  async down({ builder }) {
    await builder.dropField('user', 'mustChangePassword');
  },
});

export default migration;
