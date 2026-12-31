import type { AppConfigAccessor } from '@nocobase/app-server/config';
import project from '../../../.nb-studio/project.json' with { type: 'json' };
import type { IdentitySettings } from './settings.js';

// 期望启用与实际启用分开。只有环境变量的显式关闭才覆盖双凭据自动启用。
export function identityInfo(config: AppConfigAccessor) {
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
    config.get<string>('app.publicOrigin')?.replace(/\/$/u, '') ||
    'http://127.0.0.1:' + String(config.get('server.port') ?? 13000);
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
