import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import {
  sourceCommit,
  stampedRelease,
} from '../../server/config/build-info.js';

it('uses only a release stamped after installation in the deployment archive', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'app-build-'));
  try {
    expect(stampedRelease(root, '2.1.0')).toBe('');
    mkdirSync(path.join(root, 'storage'));
    writeFileSync(path.join(root, 'storage/source-version'), '2.1.0');
    expect(stampedRelease(root, '2.1.0')).toBe('');
    expect(stampedRelease(root, '1.0.70')).toBe('1.0.70');
    mkdirSync(path.join(root, '.git'));
    expect(stampedRelease(root, '1.0.70')).toBe('');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('uses the first seven hex digits of the source commit in a gitless preview', () => {
  expect(
    sourceCommit(tmpdir(), '0123456789abcdef'.repeat(2) + '01234567'),
  ).toBe('0123456');
  expect(sourceCommit(tmpdir(), '3.0.0-beta.15')).toBe('');
});
