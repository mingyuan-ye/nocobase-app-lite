import { spawnSync } from 'node:child_process';
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';

const cli = path.join(
  path.dirname(
    createRequire(import.meta.url).resolve('@nocobase/app-cli/package.json'),
  ),
  'bin/run.js',
);

function prepareBuild(platformVersion = '1.0.0') {
  const root = mkdtempSync(path.join(tmpdir(), 'esbuild-retarget-'));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const modules = path.join(root, 'dist/node_modules');
  const target = path.join(modules, '@esbuild/linux-x64');
  const esbuild = path.join(modules, 'esbuild');
  const entry = path.join(esbuild, 'bin/esbuild');
  mkdirSync(path.join(target, 'bin'), { recursive: true });
  mkdirSync(path.dirname(entry), { recursive: true });
  writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ nocobase: { templateKind: 'app' } }),
  );
  writeFileSync(
    path.join(esbuild, 'package.json'),
    JSON.stringify({ name: 'esbuild', version: '1.0.0' }),
  );
  writeFileSync(
    path.join(target, 'package.json'),
    JSON.stringify({
      name: '@esbuild/linux-x64',
      version: platformVersion,
      os: ['linux'],
      cpu: ['x64'],
    }),
  );
  writeFileSync(path.join(target, 'bin/esbuild'), 'linux-x64');
  // The installer can hard-link the CLI to a binary shared with other installs.
  const host = path.join(root, 'host-binary');
  writeFileSync(host, 'darwin-arm64');
  linkSync(host, entry);

  return { root, entry, host };
}

function retarget(root: string) {
  return spawnSync(
    process.execPath,
    [cli, 'dist', 'retarget', '--target', 'linux-x64'],
    {
      cwd: root,
      encoding: 'utf8',
    },
  );
}

it('retargets the esbuild CLI even when the target package is already installed', () => {
  const { root, entry, host } = prepareBuild();
  const result = retarget(root);
  expect(result.status).toBe(0);
  expect(readFileSync(entry, 'utf8')).toBe('linux-x64');
  if (process.platform !== 'win32')
    expect(statSync(entry).mode & 0o111).toBe(0o111);
  expect(readFileSync(host, 'utf8')).toBe('darwin-arm64');
});

it('rejects a target binary that does not match the esbuild API version', () => {
  const { root } = prepareBuild('1.0.1');
  const result = retarget(root);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('@esbuild/linux-x64@1.0.0');
});
