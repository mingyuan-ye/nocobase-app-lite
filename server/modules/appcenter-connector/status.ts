import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { identityInfo } from '../identity-oidc/status.js';

export const connectorVersion = 1;

export function connectorSettings(app: Application) {
  const { config } = app;
  const secret = config.get<string>('appcenter.connectorSecret') ?? '';
  const requested = config.get('appcenter.enabled') === true;
  const oidc = identityInfo(config).enabled;
  const ready =
    typeof secret === 'string' && Buffer.byteLength(secret.trim()) >= 32;
  return {
    enabled: requested && oidc && ready,
    secret,
    secretWarning: requested && oidc && !ready,
  };
}

export async function connectorStatus(app: Application) {
  const { enabled, secretWarning } = connectorSettings(app);
  const latest = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom('appCenterAudit')
    .select(['occurredAt', 'status'])
    .where('actor', '=', 'appcenter')
    .orderBy('id', 'desc')
    .executeTakeFirst();
  return {
    enabled,
    connectorVersion,
    secretWarning,
    lastCalledAt: latest
      ? new Date(latest.occurredAt as Date).toISOString()
      : null,
    lastStatus: latest ? Number(latest.status) : null,
  };
}
