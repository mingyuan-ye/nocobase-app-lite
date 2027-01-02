import { connectorRoutes } from '../modules/appcenter-connector/index.js';
import { identityInvitations } from './identity-invitations.js';
import type { Application } from '@nocobase/app-server/application';
import type { AppRouteContribution } from '@nocobase/app-server/router';

import { appVersionRoutes } from './app-version.js';

const routes: readonly AppRouteContribution<Application>[] = [
  appVersionRoutes,
  connectorRoutes,
  identityInvitations,
];

export default routes;
