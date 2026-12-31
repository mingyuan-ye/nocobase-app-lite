import defaultAccess from '@nocobase/app-plugin-authz-default-access/client';
import {
  defineClientPlugin,
  defineClientPlugins,
  type AppClientPlugins,
} from '@nocobase/app-client/plugins';
import auditLocales from '@nocobase/audit/locales';
import authentication from '@nocobase/app-plugin-authentication/client';
import authorization from '@nocobase/app-plugin-authorization/client';
import { pagePermissionTitles } from './pages/settings/page-permission-titles.js';
import { permissionPageCatalog } from './pages/settings/permission-catalog.js';
import users from '@nocobase/app-plugin-users/client';
import i18n from '@nocobase/app-plugin-i18n/client';
import scheduler from '@nocobase/app-plugin-scheduler/client';

import { UserPasswordAction } from './pages/settings/user-password-action.js';

const auditLabels = defineClientPlugin({
  packageName: '@nocobase/audit',
  locales: auditLocales,
});

// Array order is contribution order. A plugin is enabled by appearing in this
// list; removing its entry and its import disables it.
const clientPlugins: AppClientPlugins = defineClientPlugins([
  // client/pages/auth/login.tsx shows every authenticator in use, so nothing is declared here. Once the page renders
  // fixed entries instead, name them with `signInButtons` and `signInMethods` for System settings › Authentication.
  authentication({
    settingsComponentLoader: () =>
      import('./pages/settings/identity/authentication.js'),
  }),
  // The Roles and permissions pages list this application's pages and business objects.
  authorization({
    pageCatalog: permissionPageCatalog,
    pageTitles: pagePermissionTitles,
  }),
  defaultAccess(),
  users({ editAction: UserPasswordAction }),
  i18n(),
  auditLabels(),
  scheduler(),
]);

export default clientPlugins;
