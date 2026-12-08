import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { AuthFormStatus } from '#extensions/nocobase-auth-forms/form-parts';

import { safeReturnTo } from '#lib/return-to';

import { AuthPage } from './shared.js';

export default function ChangePasswordPage(): ReactElement | null {
  const { client, isPending, refresh, session } = useAuthentication();
  const state: unknown = useLocation().state;
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'change' | 'signOut'>();
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  if (isPending && !session) return null;
  if (!session) return <Navigate to='/login' replace />;
  if (
    !('mustChangePassword' in session.user) ||
    !session.user.mustChangePassword
  ) {
    const returnTo =
      state && typeof state === 'object' && 'returnTo' in state
        ? state.returnTo
        : undefined;
    return (
      <Navigate
        to={safeReturnTo(typeof returnTo === 'string' ? returnTo : null) ?? '/'}
        replace
      />
    );
  }

  const run = async (operation: 'change' | 'signOut', passwords?: FormData) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(operation);
    setError('');
    const failure =
      operation === 'change'
        ? t('password.changeFailed')
        : t('account.signOutFailed');
    try {
      if (operation === 'change' && passwords) {
        const currentPassword = passwords.get('currentPassword');
        const newPassword = passwords.get('newPassword');
        if (
          typeof currentPassword !== 'string' ||
          typeof newPassword !== 'string'
        )
          return;
        if (newPassword !== passwords.get('confirmation')) {
          setError(t('auth.passwordMismatch'));
          return;
        }
        const result = await client.changePassword({
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        });
        if (result.error) {
          setError(
            result.error.code === 'PASSWORD_UNCHANGED'
              ? t('password.unchanged')
              : result.error.code === 'INVALID_PASSWORD'
                ? t('password.invalidCurrent')
                : failure,
          );
          return;
        }
      } else {
        const result = await client.signOut();
        if (result.error) {
          setError(failure);
          return;
        }
      }
      await refresh();
    } catch {
      setError(failure);
    } finally {
      inFlight.current = false;
      setBusy(undefined);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run('change', new FormData(event.currentTarget));
  };

  return (
    <AuthPage
      title={t('password.changeTitle')}
      description={t('password.required')}
    >
      <form className='space-y-4' onSubmit={submit}>
        {error && <AuthFormStatus type='error'>{error}</AuthFormStatus>}
        <div className='space-y-2'>
          <Label htmlFor='currentPassword'>{t('password.current')}</Label>
          <Input
            id='currentPassword'
            name='currentPassword'
            type='password'
            autoComplete='current-password'
            required
            disabled={Boolean(busy)}
          />
        </div>
        <div className='space-y-2'>
          <Label htmlFor='newPassword'>{t('auth.newPassword')}</Label>
          <Input
            id='newPassword'
            name='newPassword'
            type='password'
            autoComplete='new-password'
            minLength={8}
            maxLength={128}
            aria-describedby='passwordPolicy'
            required
            disabled={Boolean(busy)}
          />
          <p id='passwordPolicy' className='text-sm text-muted-foreground'>
            {t('password.policy')}
          </p>
        </div>
        <div className='space-y-2'>
          <Label htmlFor='confirmation'>{t('auth.confirmNewPassword')}</Label>
          <Input
            id='confirmation'
            name='confirmation'
            type='password'
            autoComplete='new-password'
            required
            disabled={Boolean(busy)}
          />
        </div>
        <div className='flex flex-wrap gap-3'>
          <PendingButton
            type='submit'
            busy={busy === 'change'}
            pendingLabel={t('password.changing')}
            disabled={Boolean(busy)}
          >
            {t('password.changeTitle')}
          </PendingButton>
          <Button
            type='button'
            variant='outline'
            disabled={Boolean(busy)}
            onClick={() => void run('signOut')}
          >
            {t(busy === 'signOut' ? 'account.signingOut' : 'account.signOut')}
          </Button>
        </div>
      </form>
    </AuthPage>
  );
}
