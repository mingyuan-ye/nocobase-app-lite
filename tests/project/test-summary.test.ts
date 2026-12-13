import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';

const script = path.resolve(
  import.meta.dirname,
  '../../scripts/test-summary.mjs',
);

it('keeps verbose details in the log and reports failed cases and collection errors', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'test-summary-'));
  try {
    writeFileSync(
      path.join(cwd, 'cases.test.js'),
      `import { test, expect } from 'vitest';
       test('successful case', () => console.log('diagnostic detail'));
       test('broken case', () => expect(1).toBe(2));
       test.skip('later', () => {});`,
    );
    writeFileSync(
      path.join(cwd, 'suite.test.js'),
      "throw new Error('collection error');",
    );

    const run = spawnSync(process.execPath, [script], {
      cwd,
      encoding: 'utf8',
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain('FAIL cases.test.js > broken case');
    expect(run.stdout).toContain('FAIL suite.test.js');
    expect(run.stdout).toContain('3 total, 1 passed, 1 failed, 1 skipped');
    expect(run.stdout + run.stderr).not.toMatch(
      /successful case|diagnostic detail|collection error/,
    );
    const log = run.stdout.match(/^Log: (.+)$/mu)?.[1];
    expect(log).toBeDefined();
    const details = readFileSync(path.resolve(cwd, log!), 'utf8');
    expect(details).toContain('diagnostic detail');
    expect(details).toContain('collection error');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
