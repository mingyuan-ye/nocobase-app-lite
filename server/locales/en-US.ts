import type { LocaleResource } from '@nocobase/i18n';

const enUS = {
  identity: { title: 'Email invitations', manage: 'Manage email invitations' },
  scheduler: {
    prune: {
      title: 'Clean up submission receipts',
      description:
        'Delete expired receipts used to prevent duplicate submissions.',
    },
  },
};

export type AppServerResource = LocaleResource<typeof enUS>;

export default enUS;
