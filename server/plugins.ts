import concurrency from '@nocobase/app-plugin-concurrency/server';
import messageBroker from '@nocobase/app-plugin-message-broker/server';
import defaultAccess from '@nocobase/app-plugin-authz-default-access/server';
import authentication from '@nocobase/app-plugin-authentication/server';
import authorization from '@nocobase/app-plugin-authorization/server';
import users from '@nocobase/app-plugin-users/server';
import i18n from '@nocobase/app-plugin-i18n/server';
import {
  defineServerPlugins,
  type AppServerPlugins,
} from '@nocobase/app-server/plugins';
import scheduler from '@nocobase/app-plugin-scheduler/server';

const serverPlugins: AppServerPlugins = defineServerPlugins([
  concurrency,
  messageBroker,
  authentication,
  authorization,
  defaultAccess,
  users,
  i18n,
  scheduler,
]);

export default serverPlugins;
