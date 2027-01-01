import {
  defineAppConfig,
  envBoolean,
  envString,
  envStrings,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import type { IdentitySettings } from '../modules/identity-oidc/settings.js';
import project from '../../.nb-studio/project.json' with { type: 'json' };

export const identity: AppConfigFactory<IdentitySettings> = defineAppConfig({
  env: {
    AUTH_TOY666_CLIENT_ID: envString('oidc.clientId', {
      required: false,
      description:
        'Cloud Mail 给本应用分配的 Client ID。和 Secret 都填上后，自动开启邮箱登录。',
    }),
    AUTH_TOY666_CLIENT_SECRET: envString('oidc.clientSecret', {
      required: false,
      secret: true,
      description: 'Cloud Mail 的 Client Secret，仅通过密钥管理注入。',
    }),
    AUTH_TOY666_ISSUER: envString('oidc.issuer', {
      required: false,
      description: '公司邮箱登录的签发方，默认 https://mail.toy666.me。',
    }),
    AUTH_TOY666_REDIRECT_URI: envString('oidc.redirectUri', {
      required: false,
      description:
        '回调地址。留空时按 APP_PUBLIC_ORIGIN + APP_BASE_PATH + /api/auth/callback/toy666 自动计算，反向代理改写路径时才需要填。',
    }),
    AUTH_TOY666_ADMINS: envString('systemAdmins', {
      required: false,
      description: '系统管理员邮箱，逗号分隔，默认 zia@toy666.me。',
    }),
    AUTH_TOY666_ADMISSION: envString('oidc.admission', {
      required: false,
      description:
        '准入方式为 allowlist（默认，仅授权名单）或 domain（本域全员）。',
    }),
    AUTH_TOY666_DEFAULT_ROLES: envStrings('oidc.defaultRoles', ',', {
      required: false,
      description: 'domain 模式下新员工自动获得的角色，逗号分隔。',
    }),
    AUTH_TOY666_PASSWORD_LOGIN: envString('oidc.passwordLogin', {
      required: false,
      description:
        '密码登录选择 admin-only（默认，仅未绑定的 root）或 off（关闭）。',
    }),
    AUTH_TOY666_ENABLED: envString('oidc.activation', {
      required: false,
      description:
        '默认留空，自动判断。填 false 时即使 ID 和 Secret 已填也强制关闭。',
    }),
  },
  secret: ['oidc.clientSecret'],
  public: [
    'oidc.active',
    'oidc.warning',
    'oidc.admission',
    'oidc.allowedEmailDomain',
  ],
  defaults: {
    oidc: {
      enabled: project.features.oidcLogin,
      activation: '',
      redirectUri: '',
      issuer: 'https://mail.toy666.me',
      clientId: '',
      clientSecret: '',
      allowedEmailDomain: 'toy666.me',
      admission:
        project.features.oidcAdmission === 'domain' ? 'domain' : 'allowlist',
      defaultRoles: [],
      adminRoles: [],
      passwordLogin: 'admin-only',
    },
    systemAdmins: 'zia@toy666.me',
  },
});
export const appcenter = defineAppConfig({
  env: {
    APPCENTER_ENABLED: envBoolean('enabled', {
      required: false,
      description: '填 true 启用应用中心连接器，需先开启公司邮箱登录。',
    }),
    APPCENTER_CONNECTOR_SECRET: envString('connectorSecret', {
      required: false,
      secret: true,
      description:
        '应用中心为本应用生成的连接器密钥，至少 32 字节。仅通过密钥管理注入。',
    }),
    APPCENTER_ALLOWED_IPS: envStrings('allowedIps', ',', {
      required: false,
      description: '允许调用的来源 IP 或 CIDR，逗号分隔。留空不限制。',
    }),
    APPCENTER_ASSIGNABLE_ROLES: envStrings('assignableRoles', ',', {
      required: false,
      description:
        '允许分配的角色键，逗号分隔。留空允许全部普通角色，始终排除 root 和管理员角色。',
    }),
  },
  secret: ['connectorSecret'],
  defaults: {
    enabled: project.features.appCenter,
    accessMode: 'granted',
    connectorSecret: '',
    allowedIps: [] as string[],
    assignableRoles: [] as string[],
  },
});
