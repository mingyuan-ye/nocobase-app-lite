import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import {
  useEffect,
  useEffectEvent,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import { Navigate, useLocation } from 'react-router';

import { safeReturnTo } from '#lib/return-to';

export const PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED';

export function PasswordChangeGate({
  children,
  apiEvents,
}: PropsWithChildren<{ readonly apiEvents?: EventTarget }>): ReactNode {
  const { session, refresh } = useAuthentication();
  const { pathname, search, hash } = useLocation();
  const requiresChange =
    session &&
    'mustChangePassword' in session.user &&
    session.user.mustChangePassword === true;
  const refreshIfNeeded = useEffectEvent(() => {
    if (session && !requiresChange) void refresh().catch(() => undefined);
  });

  useEffect(() => {
    const onRequired = () => refreshIfNeeded();
    apiEvents?.addEventListener(PASSWORD_CHANGE_REQUIRED, onRequired);
    return () =>
      apiEvents?.removeEventListener(PASSWORD_CHANGE_REQUIRED, onRequired);
  }, [apiEvents]);

  if (requiresChange && pathname !== '/change-password') {
    return (
      <Navigate
        to='/change-password'
        state={{
          returnTo:
            pathname === '/login'
              ? (safeReturnTo(new URLSearchParams(search).get('redirect')) ??
                '/')
              : pathname + search + hash,
        }}
        replace
      />
    );
  }

  return children;
}
