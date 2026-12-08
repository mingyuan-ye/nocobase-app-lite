import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { UsersClient } from '@nocobase/app-plugin-users/client';
import { APP_NS, useTranslation } from '@nocobase/i18n/client';
import { useId, useState, type FormEvent, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

export function UserPasswordAction({
  userId,
  disabled,
}: {
  readonly userId: string;
  readonly disabled: boolean;
}): ReactElement | null {
  const { can } = useCan({
    resource: { type: 'user', id: userId },
    action: 'reset-password',
  });
  const { t } = useTranslation(APP_NS);
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const passwordId = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  if (!can) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;
    const password = new FormData(event.currentTarget).get('password');
    if (typeof password !== 'string') return;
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
        <form className='space-y-3' onSubmit={(event) => void submit(event)}>
          <div className='space-y-2'>
            <Label htmlFor={passwordId}>{t('password.temporary')}</Label>
            <Input
              id={passwordId}
              name='password'
              type='password'
              autoComplete='new-password'
              minLength={8}
              maxLength={128}
              required
              disabled={disabled || submission.submitting}
              aria-describedby={`${passwordId}-hint`}
            />
            <p
              id={`${passwordId}-hint`}
              className='text-sm text-muted-foreground'
            >
              {t('password.resetHint')}
            </p>
          </div>
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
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
        </form>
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
