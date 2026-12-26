import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck } from 'lucide-react';
import type { ReactElement } from 'react';

import { attribution } from '../../locales/system/attribution.js';
import { useShellConfig } from '#lib/shell-config';
import { SidebarFooter, useSidebar } from '#components/ui/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

export function AppSidebarFooter(): ReactElement | null {
  const { t } = useTranslation();
  const { isMobile, state } = useSidebar();
  const { sidebarFooter } = useShellConfig();
  if (sidebarFooter === false) return null;

  const collapsed = state === 'collapsed' && !isMobile;
  if (typeof sidebarFooter === 'object') {
    if (collapsed) return null;
    const { href, title, subtitle } = sidebarFooter;
    return (
      <SidebarFooter
        data-footer='default'
        className='shrink-0 border-t border-sidebar-border px-4 text-xs'
      >
        {href ? (
          <a
            className='truncate font-medium hover:underline'
            href={href}
            target='_blank'
            rel='noopener noreferrer'
          >
            {title}
          </a>
        ) : (
          <span className='truncate font-medium'>{title}</span>
        )}
        {subtitle && (
          <span className='truncate text-muted-foreground'>{subtitle}</span>
        )}
      </SidebarFooter>
    );
  }

  const label = t('shell.attribution', { defaultValue: attribution });
  const brandUrl = 'https://www.nocobase.com/';
  if (collapsed) {
    return (
      <SidebarFooter className='shrink-0 items-center p-1'>
        <Tooltip>
          <TooltipTrigger
            render={
              <a
                href={brandUrl}
                target='_blank'
                rel='noopener noreferrer'
                aria-label={label}
                lang='en'
                className='rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground'
              >
                <ShieldCheck className='size-4' />
              </a>
            }
          />
          <TooltipContent side='right' lang='en'>
            {label}
          </TooltipContent>
        </Tooltip>
      </SidebarFooter>
    );
  }

  return (
    <SidebarFooter data-footer={sidebarFooter} className='shrink-0 p-0'>
      <a
        href={brandUrl}
        target='_blank'
        rel='noopener noreferrer'
        lang='en'
        className='py-1 text-center font-attribution text-2xs leading-tight tracking-tight whitespace-nowrap text-muted-foreground hover:underline'
      >
        {label}
      </a>
    </SidebarFooter>
  );
}
