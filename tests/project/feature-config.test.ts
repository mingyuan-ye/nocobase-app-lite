import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { expect, it } from 'vitest';
import { bindAppCommand, runAppCommand } from '@nocobase/app-testing/cli';
import IdentitySetup from '../../cli/commands/lib/identity-setup.js';

const project = '.nb-studio/project.json';
const example = 'config.example.yml';
it('ships the project defaults imported by the identity config in the source package', async () => {
  const manifest = JSON.parse(await readFile('package.json', 'utf8'));
  expect(manifest.files).toContain(project);
});

async function files(root: string) {
  return Promise.all(
    [project, example].map((file) => readFile(join(root, file), 'utf8')),
  );
}
function check([json, yaml]: string[]) {
  const { features } = JSON.parse(json);
  const {
    identity: { oidc },
    appcenter,
  } = parse(yaml);
  expect(typeof oidc.enabled).toBe('boolean');
  expect(typeof appcenter.enabled).toBe('boolean');
  expect(['allowlist', 'domain']).toContain(oidc.admission);
  expect(appcenter.accessMode).toBe('granted');
  expect(oidc.clientSecret).toBe('');
  expect(features).toMatchObject({
    oidcLogin: oidc.enabled,
    oidcAdmission: oidc.admission,
    appCenter: appcenter.enabled,
    appCenterAccessMode: appcenter.accessMode,
  });
  expect(appcenter.enabled && !oidc.enabled).toBe(false);
}
it('keeps the recorded choices consistent with the template and rejects drift', async () => {
  const [json, yaml] = await files(process.cwd());
  check([json, yaml]);
  const record = JSON.parse(json);
  record.features.oidcLogin = !record.features.oidcLogin;
  expect(() => check([JSON.stringify(record), yaml])).toThrow();
});
it('validates the CLI before writing and updates only the project choices', async ({
  onTestFinished,
}) => {
  const rootDir = await mkdtemp(join(tmpdir(), 'identity-'));
  onTestFinished(() => rm(rootDir, { recursive: true, force: true }));
  const before = await files(process.cwd());
  await mkdir(join(rootDir, '.nb-studio'));
  await writeFile(join(rootDir, project), before[0]);
  await writeFile(join(rootDir, example), before[1]);
  const command = bindAppCommand(IdentitySetup, {
    rootDir,
    id: 'identity:setup',
    loadRuntime: async () => {
      throw new Error();
    },
    createApp: () => {
      throw new Error();
    },
  });
  for (const args of [
    ['--oidc', 'no', '--appcenter', 'yes'],
    [
      '--oidc',
      'yes',
      '--admission',
      'domain',
      '--appcenter',
      'no',
      '--admins',
      'a@evil.com@toy666.me',
    ],
  ]) {
    const result = await runAppCommand(command, [...args, '--json']);
    expect(result.exitCode).toBe(1);
    expect(await files(rootDir)).toEqual(before);
  }
  const success = await runAppCommand(command, [
    '--json',
    '--oidc',
    'yes',
    '--admission',
    'domain',
    '--appcenter',
    'yes',
    '--admins',
    'A@toy666.me',
  ]);
  expect(success.json()).toMatchObject({ ok: true });
  const after = await files(rootDir);
  check(after);
  expect(parse(after[1]).identity.systemAdmins).toBe('a@toy666.me');
  expect(parse(after[1]).appcenter.enabled).toBe(true);
});
