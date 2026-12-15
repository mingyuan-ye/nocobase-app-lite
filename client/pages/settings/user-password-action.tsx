import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import {
  UsersClient,
  useUserPermission,
} from '@nocobase/app-plugin-users/client';
import { APP_NS, useTranslation } from '@nocobase/i18n/client';
import { useId, useState, type FormEvent, type ReactElement } from 'react';

import { FeedbackForm } from '#components/feedback-form';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { FieldError } from '#components/ui/field';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

export function UserPasswordAction({
  userId,
  canResetPassword,
  disabled,
}: {
  readonly userId: string;
  readonly canResetPassword: boolean;
  readonly disabled: boolean;
}): ReactElement | null {
  const canReset = useUserPermission('resetPassword') && canResetPassword;
  const { t } = useTranslation(APP_NS);
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const passwordId = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  if (!canReset) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;
    const password = new FormData(event.currentTarget).get('password');
    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      password.length > 128
    ) {
      setError(t('password.length'));
      return;
    }
    setError('');
    try {
      const succeeded = await submission.run(
        { userId, password },
        async (key) => {
          await new UsersClient(api).resetPassword(userId, password, key);
          return true;
        },
      );
      if (succeeded) {
        setOpen(false);
        toaster.show({ type: 'success', title: t('password.resetSuccess') });
      }
    } catch (failure) {
      setError(
        failure instanceof ApiClientError &&
          failure.reason === 'PASSWORD_UNCHANGED'
          ? t('password.unchanged')
          : t('password.resetFailed'),
      );
    }
  };

  return (
    <section className='mt-6 space-y-3 border-t pt-4'>
      {open ? (
        <FeedbackForm
          className='space-y-3'
          onSubmit={submit}
          submitting={submission.submitting}
        >
          <div className='space-y-2'>
            <Label htmlFor={passwordId}>{t('password.temporary')}</Label>
            <Input
              id={passwordId}
              name='password'
              type='password'
              autoComplete='new-password'
              aria-required='true'
              aria-invalid={Boolean(error)}
              disabled={disabled || submission.submitting}
              aria-describedby={
                error
                  ? `${passwordId}-hint ${passwordId}-error`
                  : `${passwordId}-hint`
              }
            />
            <FieldError id={`${passwordId}-error`}>{error}</FieldError>
            <p
              id={`${passwordId}-hint`}
              className='text-sm text-muted-foreground'
            >
              {t('password.resetHint')}
            </p>
          </div>
          <div className='flex flex-wrap gap-2'>
            <PendingButton
              type='submit'
              busy={submission.submitting}
              pendingLabel={t('auth.resetting')}
              disabled={disabled || submission.submitting}
            >
              {t('password.resetTitle')}
            </PendingButton>
            <Button
              type='button'
              variant='outline'
              disabled={submission.submitting}
              onClick={() => {
                setOpen(false);
                setError('');
              }}
            >
              {t('password.cancel')}
            </Button>
          </div>
        </FeedbackForm>
      ) : (
        <Button
          type='button'
          variant='outline'
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          {t('password.resetTitle')}
        </Button>
      )}
    </section>
  );
}
