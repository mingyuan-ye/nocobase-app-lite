import { useClientApplication } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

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
  if (state === 'collapsed' && !isMobile) return null;

  const title = config.get<string>('app.title');
  const version = config.public.get('app.version')?.trim();
  const name = <span className='truncate font-medium'>{title}</span>;

  return (
    <SidebarFooter className='shrink-0 border-t border-sidebar-border px-4 py-3 text-xs'>
      {version ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <div
                tabIndex={0}
                className='flex min-w-0 flex-col items-start gap-1 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>span]:max-w-full'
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
