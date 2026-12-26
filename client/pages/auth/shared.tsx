import type { ReactElement, ReactNode } from 'react';

import { AuthSplitLayout } from '#extensions/nocobase-auth-split-layout/auth-split-layout';
import { useShellConfig } from '#lib/shell-config';

import { ThemedLogo } from '../../layouts/components/app-brand.js';

import './auth-page.css';

export interface AuthPageProps {
  readonly className?: string;
  readonly title: ReactNode;
  readonly description: ReactNode;
  readonly children: ReactNode;
}

export function AuthPage({
  children,
  className,
  description,
  title,
}: AuthPageProps): ReactElement {
  // The square mark and the title of `client.app`, as in the collapsed sidebar.
  const { brand } = useShellConfig();
  return (
    <AuthSplitLayout
      aside={
        <div className='auth-brand-panel absolute inset-0' aria-hidden='true' />
      }
      className={['auth-page', className].filter(Boolean).join(' ')}
      description={description}
      logo={
        <ThemedLogo
          alt=''
          dark={brand.logo.markDark}
          fallback={<span aria-hidden />}
          light={brand.logo.mark}
        />
      }
      name={brand.title}
      title={title}
    >
      {children}
    </AuthSplitLayout>
  );
}
