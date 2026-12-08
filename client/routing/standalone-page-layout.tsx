import type { ReactElement } from 'react';
import { Outlet } from 'react-router';

import { AppUpdateBanner } from '../layouts/components/app-update-banner.js';

export function StandalonePageLayout(): ReactElement {
  return (
    <div className='relative min-h-svh'>
      <AppUpdateBanner />
      <Outlet />
    </div>
  );
}
