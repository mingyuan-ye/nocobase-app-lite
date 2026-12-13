---
name: Verified pitfalls
description: Diagnose an empty changed-test selection or a new project that still identifies itself as the template.
type: feedback
modified: 2026-12-13
---

## Documentation edits can select zero tests

**Why:** Changing only `AGENTS.md` and its linked documents gives an empty `vitest list --changed --filesOnly` result. The link test reads Markdown from disk, outside the module graph.

**How to apply:** Run `pnpm test tests/project/agents-md.test.ts` explicitly after moving guidance. For other filesystem inputs, identify their reader tests before relying on [[test-commands]].

## A new project still uses the template package name

**Why:** Exporting a Git tag bypasses the package-name rewrites performed by the scaffold tool. A display title change leaves the client runtime and service provider identifiers untouched.

**How to apply:** Match `client/runtime.ts` and `client/service-provider.ts` to the new `package.json` name, preserving the provider's `/client` suffix. Verify with `pnpm test tests/project/template-package-name.test.ts`.

For a new project, add a section only after reproducing a symptom and verifying the cause, remedy and check. Remove entries that no longer apply.
