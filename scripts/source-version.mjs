import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import manifest from '../package.json' with { type: 'json' };

// The release runner installs a clean git archive, then stamps its temporary
// manifest. Record the pre-stamp value so an ordinary package is never a release.
if (process.env.CI === 'true' && !existsSync('.git')) {
  mkdirSync('storage', { recursive: true });
  writeFileSync('storage/source-version', manifest.version ?? '');
}
