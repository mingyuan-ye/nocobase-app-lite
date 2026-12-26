import { resolveAppUrl, useClientApplication } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { useAppUpdate } from '#hooks/use-app-update';
import { refreshForVersion } from '#lib/version-refresh';
import { releaseVersion } from '../../config/app-update.js';

export function AppUpdateBanner(): ReactElement | null {
  const { config } = useClientApplication();
  const { t } = useTranslation();
  const version = releaseVersion(config);
  const { state, seconds, requestRefresh } = useAppUpdate(
    import.meta.env.PROD ? version : undefined,
    resolveAppUrl('/api/appVersion'),
    refreshForVersion,
  );

  if (state.kind === 'current') return null;

  return (
    <div className='flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-current/15 bg-(--status-warning-background) px-4 py-2 text-sm text-(--status-warning)'>
      <div className='flex min-w-0 items-center gap-2'>
        <TriangleAlert aria-hidden className='size-4 shrink-0' />
        {state.kind === 'unavailable' ? (
          <p role='status'>{t('appUpdate.unavailable')}</p>
        ) : (
          <>
            <p role='status' className='sr-only'>
              {t('appUpdate.available', { version: state.version })}
            </p>
            <p aria-hidden className='font-medium'>
              {t('appUpdate.countdown', {
                version: state.version,
                count: seconds,
              })}
            </p>
          </>
        )}
      </div>
      {state.kind === 'update' && (
        <Button size='sm' onClick={requestRefresh}>
          {t('appUpdate.refresh')}
        </Button>
      )}
    </div>
  );
}
