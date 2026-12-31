import {
  defineAppConfig,
  envBoolean,
  envString,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import type { IdentitySettings } from '../modules/identity-oidc/settings.js';

export const identity: AppConfigFactory<IdentitySettings> = defineAppConfig({
  env: {
    AUTH_TOY666_ENABLED: envBoolean('oidc.enabled', { required: false }),
    AUTH_TOY666_ISSUER: envString('oidc.issuer', { required: false }),
    AUTH_TOY666_CLIENT_ID: envString('oidc.clientId', { required: false }),
    AUTH_TOY666_CLIENT_SECRET: envString('oidc.clientSecret', {
      secret: true,
      required: false,
    }),
    AUTH_TOY666_ADMINS: envString('systemAdmins', { required: false }),
  },
  secret: ['oidc.clientSecret'],
  public: ['oidc.enabled', 'oidc.admission', 'oidc.allowedEmailDomain'],
  defaults: {
    oidc: {
      enabled: false,
      issuer: 'https://mail.toy666.me',
      clientId: '',
      clientSecret: '',
      allowedEmailDomain: 'toy666.me',
      admission: 'allowlist',
      defaultRoles: [],
      adminRoles: [],
      passwordLogin: 'admin-only',
    },
    systemAdmins: '',
  },
});
export const appcenter = defineAppConfig({
  defaults: { enabled: false, accessMode: 'granted' },
});
