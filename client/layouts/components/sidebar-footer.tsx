import { useClientApplication } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useShellConfig } from '#lib/shell-config';
import { SidebarFooter, useSidebar } from '#components/ui/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

export function AppSidebarFooter(): ReactElement | null {
  const { config } = useClientApplication();
  const { t } = useTranslation();
  const { isMobile, state } = useSidebar();
  const { sidebarFooter } = useShellConfig();
  if (sidebarFooter === false || (state === 'collapsed' && !isMobile))
    return null;

  const custom = typeof sidebarFooter === 'object' ? sidebarFooter : undefined;
  const compact = sidebarFooter === 'compact';

  const title = custom?.title ?? config.get<string>('app.title');
  const version = config.public.get('app.version')?.trim();
  const name = custom?.href ? (
    <a
      className='truncate font-medium hover:underline'
      href={custom.href}
      target='_blank'
      rel='noopener noreferrer'
    >
      {title}
    </a>
  ) : (
    <span className='truncate font-medium'>{title}</span>
  );

  return (
    <SidebarFooter
      data-footer={compact ? 'compact' : 'default'}
      className='shrink-0 border-t border-sidebar-border px-4 py-3 text-xs'
    >
      {custom ? (
        <>
          {name}
          {custom.subtitle && (
            <span className='truncate text-muted-foreground'>
              {custom.subtitle}
            </span>
          )}
        </>
      ) : version ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <div
                tabIndex={0}
                className={`flex min-w-0 gap-1 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>span]:max-w-full ${compact ? 'items-center justify-between' : 'flex-col items-start'}`}
              />
            }
          >
            {name}
            <span className='break-all text-muted-foreground'>v{version}</span>
          </TooltipTrigger>
          <TooltipContent side='right'>
            {t('appUpdate.buildVersion', { version })}
          </TooltipContent>
        </Tooltip>
      ) : (
        name
      )}
    </SidebarFooter>
  );
}
