import {
  resolveListState,
  useClientApplication,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { actionAccess } from '@nocobase/authorization/core';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import routes from '@nocobase/app-plugin-users/client/routes';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { lazy, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PlusIcon } from 'lucide-react';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PendingButton } from '#components/pending-button';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Tabs, TabsTrigger, TabsList, TabsContent } from '#components/ui/tabs';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '#components/ui/alert-dialog';
import { useListData } from '#hooks/use-list-data';
import { InvitationForm } from './invitation-form.js';

const Users = lazy(
  routes
    .flatMap((group) => group.routes)
    .find((route) => route.name === 'settingsUsers')!.componentLoader!,
);
export default function UserSettings() {
  const { config } = useClientApplication();
  if (
    !config.public.get('identity.oidc.active') ||
    config.public.get('identity.oidc.admission') !== 'allowlist'
  )
    return <Users />;
  return <UserTabs />;
}
function UserTabs() {
  const { can } = useCan(actionAccess('identityInvitations', 'manage'));
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  if (!can) return <Users />;
  return (
    <Tabs
      value={params.get('tab') === 'email' ? 'email' : 'users'}
      onValueChange={(value) =>
        setParams(value === 'email' ? { tab: 'email' } : {})
      }
      className='min-w-0 gap-0'
    >
      <TabsList variant='line' className='mx-4 mt-4 sm:mx-6 md:mx-8'>
        <TabsTrigger value='users'>{t('identity.users')}</TabsTrigger>
        <TabsTrigger value='email'>{t('identity.invitations')}</TabsTrigger>
      </TabsList>
      <TabsContent value='users'>
        <Users />
      </TabsContent>
      <TabsContent value='email' className='min-w-0'>
        <Invitations />
      </TabsContent>
    </Tabs>
  );
}

interface Invitation {
  id: string;
  email: string;
  roles: string[];
  note: string | null;
  expiresAt: string | null;
  consumedAt: string | null;
}
const resource = 'identityInvitations';
function Invitations() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [target, setTarget] = useState<Invitation>();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const request = useListData<{
    data: { items: Invitation[]; roles: string[] };
  }>(resource);
  const current = request.data?.data;
  const q = params.get('q') ?? '';
  const rows =
    current?.items.filter((row) =>
      (row.email + ' ' + (row.note ?? ''))
        .toLowerCase()
        .includes(q.toLowerCase()),
    ) ?? [];
  const search = (value: string) =>
    setParams({ tab: 'email', ...(value ? { q: value } : {}) });
  const closeTo =
    '?' + new URLSearchParams({ tab: 'email', ...(q ? { q } : {}) }).toString();
  async function revoke() {
    if (!target) return;
    try {
      const ok = await submission.run({ id: target.id }, async (key) => {
        await api.request({
          method: 'DELETE',
          path: resource + '/' + target.id,
          headers: { 'Idempotency-Key': key },
        });
        return true;
      });
      if (ok) {
        setTarget(undefined);
        request.reload();
        toaster.show({ type: 'success', title: t('identity.removed') });
      }
    } catch {
      toaster.show({ type: 'error', title: t('identity.failed') });
    }
  }
  const cell = (value?: string | null) =>
    value ? (
      <span className='block max-w-64 truncate' title={value}>
        {value}
      </span>
    ) : (
      <span className='text-muted-foreground'>—</span>
    );
  const columns: ColumnDef<Invitation>[] = [
    {
      accessorKey: 'email',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('identity.email')} />
      ),
      cell: ({ row }) => cell(row.original.email),
      enableHiding: false,
    },
    {
      id: 'status',
      header: t('identity.status'),
      cell: ({ row: { original: item } }) =>
        item.consumedAt ? (
          <StatusBadge tone='success'>{t('identity.consumed')}</StatusBadge>
        ) : item.expiresAt && Date.parse(item.expiresAt) <= Date.now() ? (
          <StatusBadge tone='warning'>{t('identity.expired')}</StatusBadge>
        ) : (
          <StatusBadge tone='info'>{t('identity.pending')}</StatusBadge>
        ),
    },
    {
      id: 'roles',
      header: t('identity.roles'),
      cell: ({ row }) => cell(row.original.roles.join(', ')),
    },
    {
      accessorKey: 'expiresAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('identity.expiry')} />
      ),
      cell: ({ row: { original: item } }) =>
        item.expiresAt
          ? new Date(item.expiresAt).toLocaleString(i18n.language)
          : t('identity.never'),
    },
    {
      id: 'note',
      header: t('identity.note'),
      cell: ({ row }) => cell(row.original.note),
    },
    {
      id: 'actions',
      cell: ({ row }) => (
        <RowActions
          label={t('identity.actions', { email: row.original.email })}
          actions={[
            {
              key: 'revoke',
              label: t('identity.revoke'),
              destructive: true,
              onClick: () => setTarget(row.original),
            },
          ]}
        />
      ),
    },
  ];
  return (
    <PageContainer>
      <PageHeader
        title={t('identity.invitations')}
        description={t('identity.hint')}
        actions={
          <Button
            disabled={!current}
            onClick={() =>
              setParams({ ...Object.fromEntries(params), add: '1' })
            }
          >
            <PlusIcon />
            {t('identity.create')}
          </Button>
        }
      />
      <DataTable
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        listState={resolveListState(
          {
            data: current,
            error: request.error,
            isPending: request.loading && !current,
          },
          rows.length,
          !!q,
        )}
        onRetry={request.reload}
        loading={request.loading}
        searchBox={{ label: t('identity.search'), value: q, onSearch: search }}
        filtered={!!q}
        onClearFilters={() => search('')}
        getColumnLabel={(column) =>
          column.id === 'email' ? t('identity.email') : t('identity.expiry')
        }
      />
      {params.has('add') && current ? (
        <InvitationForm
          roles={current.roles}
          closeTo={closeTo}
          reload={request.reload}
        />
      ) : null}
      <AlertDialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open && !submission.submitting) setTarget(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className='wrap-anywhere'>
              {t('identity.confirm', { email: target?.email })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('identity.warning')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submission.submitting}>
              {t('identity.cancel')}
            </AlertDialogCancel>
            <PendingButton
              variant='destructive'
              busy={submission.submitting}
              onClick={() => void revoke()}
            >
              {t('identity.revoke')}
            </PendingButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}
