import { useClientApplication } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useIdentityInfo } from '#pages/settings/identity/info';

export function IdentityWarning() {
  const { config } = useClientApplication();
  return config.public.get('identity.oidc.warning') ? <AdminWarning /> : null;
}
function AdminWarning() {
  const { can } = useCan('unrestricted');
  const { info } = useIdentityInfo();
  const { t } = useTranslation();
  if (!can || !info) return null;
  return (
    <div
      role='alert'
      className='max-h-40 overflow-y-auto border-b bg-muted px-4 py-3 text-sm wrap-anywhere'
    >
      {info.appCenterWarning ? <p>{t('identity.appCenter')}</p> : null}
      {info.missing.length ? (
        <p>{t('identity.missing', { variables: info.missing.join(', ') })}</p>
      ) : null}
      <code className='select-all'>{info.redirectUri}</code>
    </div>
  );
}
