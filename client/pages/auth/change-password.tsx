import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState, type FormEvent, type ReactElement } from 'react';
import { Navigate, useLocation } from 'react-router';

import { FeedbackForm } from '#components/feedback-form';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { FieldError } from '#components/ui/field';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { AuthFormStatus } from '#extensions/nocobase-auth-forms/form-parts';

import { safeReturnTo } from '#lib/return-to';

import { AuthPage } from './shared.js';

export default function ChangePasswordPage(): ReactElement | null {
  const { client, isPending, refresh, signedOut, session } =
    useAuthentication();
  const state: unknown = useLocation().state;
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'change' | 'signOut'>();
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmation?: string;
  }>({});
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

  const run = async (
    operation: 'change' | 'signOut',
    passwords?: { currentPassword: string; newPassword: string },
  ) => {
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
        const result = await client.changePassword({
          ...passwords,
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
        await refresh();
      } else {
        const result = await client.signOut();
        if (result.error) {
          setError(failure);
          return;
        }
        signedOut();
      }
    } catch {
      setError(failure);
    } finally {
      inFlight.current = false;
      setBusy(undefined);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    const form = new FormData(event.currentTarget);
    const readPassword = (name: string) => {
      const value = form.get(name);
      return typeof value === 'string' ? value : '';
    };
    const currentPassword = readPassword('currentPassword');
    const newPassword = readPassword('newPassword');
    const confirmation = readPassword('confirmation');
    const required = t('formFeedback.required');
    const errors = {
      currentPassword: currentPassword ? undefined : required,
      newPassword:
        newPassword.length >= 8 && newPassword.length <= 128
          ? undefined
          : t('password.length'),
      confirmation: !confirmation
        ? required
        : confirmation !== newPassword
          ? t('auth.passwordMismatch')
          : undefined,
    };
    setError('');
    setFieldErrors(errors);
    if (Object.values(errors).every((message) => message === undefined))
      void run('change', { currentPassword, newPassword });
  };

  return (
    <AuthPage
      title={t('password.changeTitle')}
      description={t('password.required')}
    >
      <FeedbackForm
        className='space-y-4'
        onSubmit={submit}
        submitting={busy === 'change'}
      >
        {error && <AuthFormStatus type='error'>{error}</AuthFormStatus>}
        <div className='space-y-2'>
          <Label htmlFor='currentPassword'>{t('password.current')}</Label>
          <Input
            id='currentPassword'
            name='currentPassword'
            type='password'
            autoComplete='current-password'
            aria-required='true'
            aria-invalid={Boolean(fieldErrors.currentPassword)}
            aria-describedby={
              fieldErrors.currentPassword ? 'currentPasswordError' : undefined
            }
            disabled={Boolean(busy)}
          />
          <FieldError id='currentPasswordError'>
            {fieldErrors.currentPassword}
          </FieldError>
        </div>
        <div className='space-y-2'>
          <Label htmlFor='newPassword'>{t('auth.newPassword')}</Label>
          <Input
            id='newPassword'
            name='newPassword'
            type='password'
            autoComplete='new-password'
            aria-required='true'
            aria-invalid={Boolean(fieldErrors.newPassword)}
            aria-describedby={
              fieldErrors.newPassword
                ? 'passwordPolicy newPasswordError'
                : 'passwordPolicy'
            }
            disabled={Boolean(busy)}
          />
          <FieldError id='newPasswordError'>
            {fieldErrors.newPassword}
          </FieldError>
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
            aria-required='true'
            aria-invalid={Boolean(fieldErrors.confirmation)}
            aria-describedby={
              fieldErrors.confirmation ? 'confirmationError' : undefined
            }
            disabled={Boolean(busy)}
          />
          <FieldError id='confirmationError'>
            {fieldErrors.confirmation}
          </FieldError>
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
      </FeedbackForm>
    </AuthPage>
  );
}
