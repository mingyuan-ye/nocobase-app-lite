import CloudMailProvider from '../modules/identity-oidc/index.js';
import SubmissionProvider from './submission.js';
import type { ApplicationServiceProviderConstructor } from '@nocobase/app-server/application';

const serviceProviders: readonly ApplicationServiceProviderConstructor[] = [
  SubmissionProvider,
  CloudMailProvider,
];

export default serviceProviders;
