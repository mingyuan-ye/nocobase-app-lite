---
name: Verified pitfalls
description: Diagnose static files returning HTML in deployment, empty test selections or a stale template name.
type: feedback
modified: 2026-12-25
---

## A static URL returns HTTP 200 with the application HTML

**Why:** Vite serves files from the root of `public/` in development. The deployed application can instead treat a root-level manifest request as client navigation and return the SPA shell. A successful status alone misses this.

**How to apply:** Put browser assets under `public/assets/` and resolve relative URLs from their actual location. Check the content type and parse the response from the built application under its mount path. For a manifest, resolve its start URL and icons against the manifest URL.

## Documentation edits can select zero tests

**Why:** Changing only `AGENTS.md` and its linked documents gives an empty `vitest list --changed --filesOnly` result. The link test reads Markdown from disk, outside the module graph.

**How to apply:** Run `pnpm test tests/project/agents-md.test.ts` explicitly after moving guidance. For other filesystem inputs, identify their reader tests before relying on [[test-commands]].

## A new project still uses the template package name

**Why:** Exporting a Git tag bypasses the package-name rewrites performed by the scaffold tool. A display title change leaves the client runtime and service provider identifiers untouched.

**How to apply:** Match `client/runtime.ts` and `client/service-provider.ts` to the new `package.json` name, preserving the provider's `/client` suffix. Verify with `pnpm test tests/project/template-package-name.test.ts`.

For a new project, add a section only after reproducing a symptom and verifying the cause, remedy and check. Remove entries that no longer apply.
