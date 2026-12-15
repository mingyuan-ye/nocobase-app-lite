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
  // What client/pages/auth/login.tsx renders besides the password form, which System settings › Authentication
  // reports: single sign-on and social buttons by provider id, and the entries of sign-in methods other plugins add,
  // such as the LDAP tab, by method id. Name each one here when you add it to the sign-in page.
  authentication({ signInButtons: [], signInMethods: [] }),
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
