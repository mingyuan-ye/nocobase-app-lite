import type { LocaleResource } from '@nocobase/i18n';

import systemEnUS from './system/en-US.js';

const enUS = {
  // The template's own copy: the shell, the sign-in pages and shared components. Keep it in
  // `./system/` so a template upgrade can replace it without touching the application's copy below.
  ...systemEnUS,
  home: {
    welcome: 'Welcome',
    overview: 'Project overview',
    overviewDescription:
      'This is where project metrics and quick links will appear.',
  },
  appUpdate: {
    buildVersion: 'Build version v{{version}}',
    unavailable: 'The system is updating. Please wait…',
    available:
      'Version v{{version}} is now available. This page will refresh automatically.',
    countdown_one:
      'Version v{{version}} is now available. Refreshing in {{count}} second.',
    countdown_other:
      'Version v{{version}} is now available. Refreshing in {{count}} seconds.',
    refresh: 'Refresh now',
  },
  password: {
    changeTitle: 'Change password',
    required: 'Change your temporary password before continuing.',
    current: 'Current password',
    temporary: 'Temporary password',
    policy: 'Use 8–128 characters and choose a different password.',
    length: 'Use 8–128 characters.',
    unchanged: 'Choose a password different from the current one.',
    invalidCurrent: 'The current password is incorrect.',
    changeFailed: 'Could not change your password. Try again.',
    changing: 'Changing password…',
    cancel: 'Cancel',
    resetTitle: 'Reset password',
    resetHint:
      'Use 8–128 characters. The user will be signed out and must change this password when they sign in.',
    resetSuccess: 'Password reset',
    resetFailed:
      'Could not reset the password. Check your access and try again.',
  },
  overrides: {
    '@nocobase/app-plugin-authentication': {
      errors: {
        PASSWORD_UNCHANGED: 'Choose a password different from the current one.',
      },
    },
    '@nocobase/app-plugin-authorization': {
      settings: { resetUserPassword: 'Reset password' },
    },
  },
  // The application's copy goes here, one group per feature. A shared group such as `navigation` is extended by
  // spreading the system one first, `navigation: { ...systemEnUS.navigation, orders: 'Orders' }`, since a group
  // written here replaces the system group of the same name rather than merging with it.
};

/**
 * The shape every locale of this application follows, derived from the English wording above.
 *
 * Anything a plugin does not translate falls back to this namespace, so a term defined here is reused everywhere
 * without each plugin repeating it.
 */
export type AppResource = LocaleResource<typeof enUS>;

export default enUS;
