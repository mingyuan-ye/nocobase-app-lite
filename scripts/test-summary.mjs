import { spawnSync } from 'node:child_process';
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep concurrent runs separate. A failed startup must never reuse an old report.
const results = path.join('storage', 'test-results');
mkdirSync(results, { recursive: true });
const directory = mkdtempSync(path.join(results, 'run-'));
const log = path.join(directory, 'vitest.log');
const report = path.join(directory, 'vitest.json');
const vitest = new URL(
  'vitest.mjs',
  import.meta.resolve('vitest/package.json'),
);
const output = openSync(log, 'w');
try {
  const run = spawnSync(
    process.execPath,
    [
      fileURLToPath(vitest),
      'run',
      '--reporter=verbose',
      '--reporter=json',
      `--outputFile.json=${report}`,
    ],
    { stdio: ['ignore', output, output] },
  );
  process.exitCode = run.status ?? 1;
  if (run.error) throw run.error;
} finally {
  closeSync(output);
  console.log(`Log: ${log}`);
}

// Parse structured results instead of matching terminal colors and stack traces.
try {
  const summary = JSON.parse(readFileSync(report, 'utf8'));
  const failed = summary.testResults.filter((file) => file.status === 'failed');
  for (const file of failed) {
    const name = path.relative(process.cwd(), file.name);
    const cases = file.assertionResults.filter(
      (test) => test.status === 'failed',
    );
    if (!cases.length) console.log(`FAIL ${name}`);
    for (const test of cases) console.log(`FAIL ${name} > ${test.fullName}`);
  }
  console.log(
    `Files: ${summary.testResults.length} total, ${failed.length} failed`,
  );
  console.log(
    `Tests: ${summary.numTotalTests} total, ${summary.numPassedTests} passed, ${summary.numFailedTests} failed, ${summary.numPendingTests} skipped, ${summary.numTodoTests} todo`,
  );
  if (process.exitCode && !failed.length)
    console.error('Vitest failed outside a test case. See the log.');
} catch {
  console.error('Vitest did not produce a readable report. See the log.');
  process.exitCode ||= 1;
}
