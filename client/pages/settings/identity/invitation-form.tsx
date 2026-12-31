import {
  ApiClientError,
  useApiClient,
  useClientApplication,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FeedbackForm } from '#components/feedback-form';
import { PendingButton } from '#components/pending-button';
import { RouteDialog } from '#components/route-dialog';
import { useRouteOverlay } from '#components/use-route-overlay';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import {
  Field,
  FieldLabel,
  FieldError,
  FieldSet,
  FieldLegend,
} from '#components/ui/field';

const initial = { email: '', roles: [] as string[], days: '', note: '' };
function Cancel() {
  const { t } = useTranslation();
  const { close } = useRouteOverlay();
  return (
    <Button variant='outline' onClick={() => void close()}>
      {t('identity.cancel')}
    </Button>
  );
}
export function InvitationForm({
  roles,
  closeTo,
  reload,
}: {
  roles: string[];
  closeTo: string;
  reload: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm({ defaultValues: initial, shouldFocusError: false });
  const { config } = useClientApplication();
  const domain = config.public
    .get('identity.oidc.allowedEmailDomain')
    ?.toLowerCase();
  const submission = useSubmission();
  const navigate = useNavigate();
  const toaster = useToaster();
  const api = useApiClient();
  const [error, setError] = useState<unknown>();
  const submit = form.handleSubmit(async (values) => {
    setError(undefined);
    try {
      const ok = await submission.run(values, async (key) => {
        const { days, ...input } = values;
        const expiresAt = days
          ? new Date(Date.now() + Number(days) * 86400000).toISOString()
          : null;
        await api.request({
          method: 'POST',
          path: 'identityInvitations',
          headers: { 'Idempotency-Key': key },
          json: { ...input, email: input.email.trim(), expiresAt },
        });
        return true;
      });
      if (ok) {
        reload();
        toaster.show({ type: 'success', title: t('identity.saved') });
        void navigate(closeTo, { replace: true });
      }
    } catch (failure) {
      if (failure instanceof ApiClientError && failure.status === 409)
        form.setError('email', { message: t('identity.duplicate') });
      else setError(failure);
    }
  });
  return (
    <RouteDialog
      title={t('identity.create')}
      description={t('identity.hint')}
      closeTo={closeTo}
      footer={
        <>
          <Cancel />
          <PendingButton busy={submission.submitting} type='submit' form={id}>
            {t('identity.create')}
          </PendingButton>
        </>
      }
    >
      <FeedbackForm
        id={id}
        className='space-y-5'
        values={form.getValues}
        savedValues={initial}
        submitting={submission.submitting}
        onSubmit={submit}
        validationErrors={form.formState.errors}
        error={error}
        errorContent={error ? t('identity.failed') : undefined}
      >
        <Field>
          <FieldLabel required htmlFor={id + 'email'}>
            {t('identity.email')}
          </FieldLabel>
          <Input
            id={id + 'email'}
            aria-required='true'
            autoComplete='off'
            inputMode='email'
            aria-invalid={!!form.formState.errors.email}
            {...form.register('email', {
              validate: (value) =>
                (z.email().safeParse(value.trim()).success &&
                  value.trim().toLowerCase().split('@')[1] === domain) ||
                t('identity.invalid', { domain }),
            })}
          />
          <FieldError>{form.formState.errors.email?.message}</FieldError>
        </Field>
        <Controller
          control={form.control}
          name='roles'
          render={({ field }) => (
            <FieldSet>
              <FieldLegend>{t('identity.roles')}</FieldLegend>
              <div className='flex flex-wrap gap-4'>
                {roles.map((role) => (
                  <FieldLabel key={role}>
                    <Checkbox
                      checked={field.value.includes(role)}
                      onCheckedChange={(checked) =>
                        field.onChange(
                          checked
                            ? [...field.value, role]
                            : field.value.filter((item) => item !== role),
                        )
                      }
                    />
                    {role}
                  </FieldLabel>
                ))}
              </div>
            </FieldSet>
          )}
        />
        <Field>
          <FieldLabel htmlFor={id + 'days'}>{t('identity.days')}</FieldLabel>
          <Input
            id={id + 'days'}
            inputMode='numeric'
            aria-invalid={!!form.formState.errors.days}
            {...form.register('days', {
              validate: (value) =>
                !value ||
                (/^\d+$/u.test(value) &&
                  Number(value) > 0 &&
                  Number(value) <= 3650) ||
                t('identity.badDays'),
            })}
          />
          <FieldError>{form.formState.errors.days?.message}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor={id + 'note'}>{t('identity.note')}</FieldLabel>
          <Input id={id + 'note'} maxLength={500} {...form.register('note')} />
        </Field>
      </FeedbackForm>
    </RouteDialog>
  );
}
