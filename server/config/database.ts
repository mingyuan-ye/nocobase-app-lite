import {
  connectionEnvironment,
  defineAppDatabaseConfig,
} from '@nocobase/app-server/database';

/** Installed official drivers are loaded synchronously when first needed. */
export default defineAppDatabaseConfig(
  ({ config, env, paths }) => {
    // Environment overrides are applied after defaults. SQLite treats database
    // as a higher-priority alias for filename, so never share it across drivers.
    const dialect =
      env.DB_DIALECT ||
      config.get('database.connections.main.dialect') ||
      'postgres';
    return {
      default: 'main',
      connections: {
        main: {
          dialect: 'postgres',
          host: 'localhost',
          port: 5432,
          ...(dialect === 'postgres' && {
            database: 'nocobase-app-lite',
            username: 'nocobase-app-lite',
          }),
          ...(dialect === 'sqlite' && {
            filename: paths.storage('database.sqlite'),
          }),
          schema: 'public',
          ssl: false,
          schemaManagement: 'managed',
          debug: false,
        },
      },
    };
  },
  // DB_DIALECT, DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME, DB_PASSWORD, DB_SSL and DB_FILENAME set the main
  // connection. Another connection declares its own, such as connectionEnvironment('analytics', 'DB_ANALYTICS').
  { env: connectionEnvironment('main') },
);
