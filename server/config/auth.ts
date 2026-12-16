import type { AppConfigFactory } from '@nocobase/app-server/config';
import {
  defineAuthConfig,
  type AuthConfig,
} from '@nocobase/app-plugin-authentication/server';
import { bearer, deviceAuthorization, username } from 'better-auth/plugins';

import manifest from '../../package.json' with { type: 'json' };

/**
 * The command-line clients that may sign in through the browser (`deviceAuthorization()`) include the application's
 * configured client and the default client used by @nocobase/app-cli-client.
 */
const configuredClientId = manifest.nocobase?.cli?.auth?.clientId;
const CLI_CLIENT_IDS = new Set(['nocobase-cli']);
if (typeof configuredClientId === 'string' && configuredClientId.trim()) {
  CLI_CLIENT_IDS.add(configuredClientId.trim());
}

// Select a named sender with passwordReset.mailer; defineAuthConfig retains AUTH_EMAIL_* for legacy inline senders.
// Automatic recovery requires passwordReset.enabled: true; leave the switch absent for custom callback compatibility.
const auth: AppConfigFactory<AuthConfig> = defineAuthConfig({
  fields: {
    'passwordReset.mailer': {
      type: 'string',
      references: 'mailers',
      description: 'Name of an application mailer.',
    },
  },
  defaults: {
    plugins: [
      username({ displayUsername: false }),
      // A CLI signs in through the browser (RFC 8628): it shows a code the person approves on `/device`, below the
      // application's base path, and receives a session token it sends as `Authorization: Bearer` (`bearer()`).
      deviceAuthorization({
        verificationUri: '/device',
        expiresIn: '10m',
        interval: '5s',
        validateClient: (clientId) => CLI_CLIENT_IDS.has(clientId),
      }),
      bearer(),
    ],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      autoSignIn: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    user: {
      additionalFields: {
        mustChangePassword: { type: 'boolean', required: false, input: false },
      },
    },
    session: { storeSessionInDatabase: true },
    account: { encryptOAuthTokens: true },
  },
});

export default auth;
