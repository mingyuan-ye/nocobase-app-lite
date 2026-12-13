---
name: Test commands
description: Select local edits, a branch, file, package or case and decide when to run the full Vitest suite.
type: project
modified: 2026-12-13
---

Run from the repository root after `pnpm install`.

- Local edits — `pnpm test:changed`. To include branch commits, use `pnpm test:changed origin/main` with the actual base ref. See [[pitfalls]] for inputs outside the import graph.
- File — `pnpm test tests/project/agents-md.test.ts`.
- Case — `pnpm test tests/project/agents-md.test.ts -t "stays within"`.
- Package — `pnpm --filter . test tests/project/agents-md.test.ts` selects the root application. For a workspace package with its own test script use `pnpm --filter <package-name> test`. Check its script before adding runner-specific flags.
- Full suite — run `pnpm test:summary` once before delivery when requested or when shared changes require broad verification. It runs both Vitest projects and prints the full log path. Each run gets a separate directory with the log and JSON results. Playwright runs separately. During iteration, use the smallest applicable selection and redirect long output to a local log.

**How to apply:** As new packages or test environments appear, replace examples with verified selectors, prerequisites and the reason a wider run is needed. Update the date and keep run results out of this file.
