import { useClientApplication } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#components/ui/empty';

export default function HomePage(): ReactElement {
  const { config } = useClientApplication();
  const { t } = useTranslation();
  const appTitle = config.get<string>('app.title')?.trim();
  // The template's default brand is used by the shell until the project is named.
  const title =
    !appTitle || appTitle === 'NocoBase' ? t('home.welcome') : appTitle;

  return (
    <PageContainer>
      <PageHeader title={title} />
      <Empty className='min-h-40 border border-border bg-card'>
        <EmptyHeader>
          <EmptyTitle role='heading' aria-level={2}>
            {t('home.overview')}
          </EmptyTitle>
          <EmptyDescription>{t('home.overviewDescription')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </PageContainer>
  );
}
