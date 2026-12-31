import type { AppConfigAccessor } from '@nocobase/app-server/config';
import project from '../../../.nb-studio/project.json' with { type: 'json' };
import type { IdentitySettings } from './settings.js';

// 期望启用与实际启用分开。只有环境变量的显式关闭才覆盖双凭据自动启用。
export function identityInfo(config: AppConfigAccessor, requestUrl?: string) {
  const oidc = config.get<IdentitySettings['oidc']>('identity.oidc');
  const id = oidc?.clientId?.trim() ?? '';
  const missing: string[] = [];
  if (!id) missing.push('AUTH_TOY666_CLIENT_ID');
  if (!oidc?.clientSecret?.trim()) missing.push('AUTH_TOY666_CLIENT_SECRET');
  const activation = oidc?.activation?.trim().toLowerCase();
  const forcedOff = activation === 'false';
  const enabled = missing.length === 0 && !forcedOff;
  const appCenterWarning = !enabled && config.get('appcenter.enabled') === true;
  const requested =
    project.features.oidcLogin ||
    oidc?.enabled ||
    activation === 'true' ||
    missing.length === 1;
  const origin =
    config.get<string>('app.publicOrigin')?.trim().replace(/\/$/u, '') ||
    (requestUrl ? new URL(requestUrl).origin : '');
  const base =
    config.get<string>('app.publicBasePath')?.replace(/\/$/u, '') ?? '';
  const redirectUri =
    oidc?.redirectUri?.trim() || origin + base + '/api/auth/callback/toy666';
  return {
    enabled,
    redirectUri,
    issuer: oidc?.issuer?.trim() || 'https://mail.toy666.me',
    clientIdPrefix: id.slice(0, 4),
    admission: oidc?.admission || 'allowlist',
    systemAdmins: config.get<string>('identity.systemAdmins') ?? '',
    missing: requested || appCenterWarning ? missing : [],
    appCenterWarning,
  };
}

// 没有请求上下文时，监听地址不能代表浏览器访问的公开源址。
export function callbackDescription(redirectUri: string) {
  return redirectUri.startsWith('/')
    ? `按访问地址动态生成，请设置 APP_PUBLIC_ORIGIN 以固定回调地址。路径 ${redirectUri}`
    : redirectUri;
}
