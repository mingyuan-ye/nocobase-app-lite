import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export function sourceCommit(root: string, archiveCommit?: string): string {
  const sha = existsSync(path.join(root, '.git'))
    ? spawnSync('git', ['rev-parse', '--verify', 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
      }).stdout?.trim()
    : archiveCommit;
  return sha && /^[0-9a-f]{40}$/u.test(sha) ? sha.slice(0, 7) : '';
}

export function stampedRelease(root: string, version: string): string {
  const baseline = path.join(root, 'storage/source-version');
  if (existsSync(path.join(root, '.git')) || !existsSync(baseline)) return '';
  return readFileSync(baseline, 'utf8') !== version &&
    /^\d+\.\d+\.\d+$/u.test(version)
    ? version
    : '';
}

// Compiled applications have no checkout. Use the metadata packed with this
// build, even when a different working tree surrounds a local dist directory.
export function buildInfo(): {
  version: string;
  commit: string;
  builtAt?: string;
} {
  if (import.meta.filename.endsWith('.ts')) {
    return {
      version: '',
      commit: sourceCommit(path.resolve(import.meta.dirname, '../..')),
    };
  }
  const file = new URL('../../client/build-info.json', import.meta.url);
  return z
    .object({
      version: z.string(),
      commit: z.string(),
      builtAt: z.string().optional(),
    })
    .parse(JSON.parse(readFileSync(file, 'utf8')));
}
