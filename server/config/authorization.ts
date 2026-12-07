import { defaultAccess } from '@nocobase/app-plugin-authz-default-access/server';
import {
  defineAppConfig,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import { type AuthorizationConfig } from '@nocobase/app-plugin-authorization/server';

// Permission sets, database, pages, settings, composites and workspace placement are built in.
const authorization: AppConfigFactory<AuthorizationConfig> = defineAppConfig(
  (_runtime) => ({
    permissionSets: { rootSet: 'root', defaultSet: 'member' },
    plugins: [defaultAccess()],
  }),
);

export default authorization;
