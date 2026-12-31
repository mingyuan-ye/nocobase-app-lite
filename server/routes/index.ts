import { identityInvitations } from './identity-invitations.js';
import type { Application } from '@nocobase/app-server/application';
import type { AppRouteContribution } from '@nocobase/app-server/router';

import { appVersionRoutes } from './app-version.js';

const routes: readonly AppRouteContribution<Application>[] = [
  appVersionRoutes,
  identityInvitations,
];

export default routes;
