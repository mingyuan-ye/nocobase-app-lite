import IdentityInfo from './commands/lib/identity-info.js';
import IdentitySetup from './commands/lib/identity-setup.js';
import {
  defineCliPlugin,
  defineCliPlugins,
  type AppCliPlugins,
} from '@nocobase/app-cli';

// Array order is command registration order. A plugin contributes its commands
// by appearing in this list; removing its entry and its import removes them.
const cliPlugins: AppCliPlugins = defineCliPlugins([
  defineCliPlugin({
    packageName: '@app/identity-cli',
    commands: { info: IdentityInfo },
    devCommands: { setup: IdentitySetup },
  }),
]);

export default cliPlugins;
