import { copyText, useToaster } from '@nocobase/app-client';
import authentication from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { CopyIcon } from 'lucide-react';
import { lazy } from 'react';
import {
  Card,
  CardHeader,
  CardContent,
  CardTitle,
  CardAction,
} from '#components/ui/card';
import { Button } from '#components/ui/button';
import { StatusBadge } from '#components/status-badge';
import { useIdentityInfo } from './info.js';

// 保留插件自己的认证器编辑、会话设置和后续升级。
const Settings = lazy(
  authentication()
    .routes.flatMap((group) => group.routes)
    .find((route) => route.name === 'authenticationSettings')!.componentLoader!,
);
export default function Authentication() {
  const { info, error } = useIdentityInfo();
  const { t } = useTranslation();
  const toaster = useToaster();
  async function copy() {
    if (!info) return;
    if (await copyText(info.redirectUri)) {
      toaster.show({ type: 'success', title: t('identity.copied') });
    } else {
      toaster.show({ type: 'error', title: t('identity.copyError') });
    }
  }
  return (
    <>
      {info ? (
        <div className='px-4 pt-4 sm:px-6 sm:pt-6 md:px-8 md:pt-8'>
          <Card>
            <CardHeader>
              <CardTitle>{t('identity.title')}</CardTitle>
              <CardAction>
                <StatusBadge tone={info.enabled ? 'success' : 'neutral'}>
                  {info.enabled
                    ? t('identity.enabled')
                    : t('identity.disabled')}
                </StatusBadge>
              </CardAction>
            </CardHeader>
            <CardContent className='space-y-4 text-sm'>
              <div className='space-y-1'>
                <div className='text-muted-foreground'>{t('identity.uri')}</div>
                <div className='flex items-center gap-2 rounded-md bg-muted px-3 py-1.5'>
                  <code className='min-w-0 flex-1 select-all wrap-anywhere'>
                    {info.redirectUri}
                  </code>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={t('identity.copy')}
                    title={t('identity.copy')}
                    onClick={() => void copy()}
                  >
                    <CopyIcon />
                  </Button>
                </div>
              </div>
              <dl className='grid gap-3 wrap-anywhere sm:grid-cols-2 xl:grid-cols-4'>
                {[
                  [t('identity.issuer'), info.issuer],
                  [
                    t('identity.prefix'),
                    info.clientIdPrefix ? info.clientIdPrefix + '…' : '—',
                  ],
                  [
                    t('identity.admission'),
                    info.admission === 'domain'
                      ? t('identity.domain')
                      : t('identity.allowlist'),
                  ],
                  [t('identity.admins'), info.systemAdmins || '—'],
                ].map(([key, value]) => (
                  <div className='space-y-1' key={key}>
                    <dt className='text-muted-foreground'>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      ) : error ? (
        <p role='alert' className='p-4'>
          {t('identity.failed')}
        </p>
      ) : null}
      <Settings />
    </>
  );
}
