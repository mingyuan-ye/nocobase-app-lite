import { useClientApplication } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck } from 'lucide-react';
import type { ReactElement } from 'react';

import { previewCommit, releaseVersion } from '../../config/app-update.js';
import { attribution } from '../../locales/system/attribution.js';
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
  const { brand, sidebarFooter } = useShellConfig();
  if (sidebarFooter === false) return null;

  const custom = typeof sidebarFooter === 'object' ? sidebarFooter : undefined;
  const compact = sidebarFooter === 'compact';

  const label = t('shell.attribution', { defaultValue: attribution });
  const accessibleLabel = label.replace('\n', ' ');
  const brandUrl = 'https://www.nocobase.com/';
  if (state === 'collapsed' && !isMobile) {
    if (custom) return null;
    return (
      <SidebarFooter className='shrink-0 items-center p-1'>
        <Tooltip>
          <TooltipTrigger
            render={
              <a
                href={brandUrl}
                target='_blank'
                rel='noopener noreferrer'
                aria-label={accessibleLabel}
                lang='en'
                className='rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground'
              >
                <ShieldCheck className='size-4' />
              </a>
            }
          />
          <TooltipContent side='right' lang='en'>
            {accessibleLabel}
          </TooltipContent>
        </Tooltip>
      </SidebarFooter>
    );
  }

  const title = custom?.title ?? brand.title;
  const version = releaseVersion(config);
  const commit = !version && previewCommit(config);
  const preview = commit ? t('appUpdate.preview', { commit }) : undefined;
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
      className='shrink-0 border-t border-sidebar-border px-4 text-xs'
    >
      {/* Preserve the line break without changing the inset or sizing of the app details. */}
      {!custom && (
        <a
          href={brandUrl}
          aria-label={accessibleLabel}
          target='_blank'
          rel='noopener noreferrer'
          lang='en'
          className='-mx-4 text-center font-attribution text-attribution leading-tight tracking-tight whitespace-pre text-muted-foreground hover:underline'
        >
          {label}
        </a>
      )}
      {custom ? (
        <>
          {name}
          {custom.subtitle && (
            <span className='truncate text-muted-foreground'>
              {custom.subtitle}
            </span>
          )}
        </>
      ) : version || preview ? (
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
            <span className='break-all text-muted-foreground'>
              {version ? `v${version}` : preview}
            </span>
          </TooltipTrigger>
          <TooltipContent side='right'>
            {version ? t('appUpdate.buildVersion', { version }) : preview}
          </TooltipContent>
        </Tooltip>
      ) : (
        name
      )}
    </SidebarFooter>
  );
}
