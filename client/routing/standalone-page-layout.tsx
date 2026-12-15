import type { ReactElement } from 'react';
import { Outlet } from 'react-router';

import { NetworkStatusBar } from '#components/network-status-bar';
import { AppUpdateBanner } from '../layouts/components/app-update-banner.js';

export function StandalonePageLayout(): ReactElement {
  return (
    <div className='relative min-h-svh'>
      <AppUpdateBanner />
      <NetworkStatusBar className='sticky top-0 z-40' />
      <Outlet />
    </div>
  );
}
