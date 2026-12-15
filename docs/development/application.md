# Application structure and maintenance

This is a NocoBase 3 application. Do not apply globally installed NocoBase 2 Skills. You are building the application itself — its pages, its API, its database tables. Everything under this directory is application-owned source code that you may edit directly.

Build application-specific features directly in the application by default. Use a plugin when the user requests one or when code reuse or modular organization calls for a separately registered, maintainable feature. Local plugins belong under `packages/`; the App builds and packages registered local plugins for deployment, so publishing is optional and only needed when distributing the plugin through a package registry. Follow [the project plugin development Skill](../../.agents/skills/nocobase-app-plugin-development/SKILL.md). Ordinary internal packages can share code without plugin registration; follow [internal packages](../../.agents/rules/workspace.md) when that is the boundary the application needs.

## Default template scope

This team template is based on NocoBase Default. See [TEMPLATE.md](../../TEMPLATE.md) for the plugin profile, defaults and upgrade instructions. It registers product capabilities but no `app-plugin-*-example` plugins, example pages, application sample services, or sample APIs. Application-owned business server routes start empty; Users supplies the standard Permission Set role scope. The application owns the localized homepage. The Users and Authorization plugins register their respective settings pages.

`database/main/` contains required permission initialization only; application-owned business migrations and seeds start empty. Do not add article history, demo seeds, or compatibility copies to this template. Existing installations retain their own executed migration sources when upgrading; see the [upgrade migration rules](../../.agents/skills/nocobase-app-upgrade/references/edge-cases.md#migrations).

## Load the development skills

**Frontend pages:** before writing any page or component, read [the UI baseline](../../.agents/skills/nocobase-app-development/references/frontend/ui-baseline.md), start from the example it names, take components from the UI Library before composing your own, and run its checks before finishing.

For creating or maintaining a plugin in this App, read [the project plugin development Skill](../../.agents/skills/nocobase-app-plugin-development/SKILL.md). It ships with `@nocobase/app-skills`; do not install a global copy. If an older global Skill has the same name, read this project's file by path and follow the upgrade Skill's migration guidance to retire the global copy after verifying the replacement.

`pnpm install` runs `pnpm nocobase skills sync` through the application's `postinstall` hook. If `.agents/skills/nocobase-app-development/` is missing, install dependencies from the application root; if install scripts were disabled or synchronized Skills are stale, run `pnpm nocobase skills sync` explicitly.

[`.agents/skills/nocobase-app-development/SKILL.md`](../../.agents/skills/nocobase-app-development/SKILL.md) holds the detailed guidance behind this file. Read it first — it routes to the reference that matches your task. Read the one page your task needs, not the whole directory.

`.agents/skills/nocobase-app-upgrade/` is a separate Skill for a separate job: merging a newer release of the template this application was generated from. Read it when the task is upgrading the template rather than building a feature — including when the user asks to upgrade NocoBase or its core version, because a newer template release is how this application moves to a newer NocoBase — and read it before touching anything — an upgrade done by copying the newest template over this application destroys the work that made it this application.

When upgrading from an older installed Skill, also read the target template package’s `AGENTS.md` and `README.MD` and fetch its declared `@nocobase/app-skills` package before editing. Follow the target’s upgrade requirements in the same upgrade, including application-owned lists and installed Registry copies. Confirm the target baseline only after conflicts are resolved and dependency, source, behavior and retained-data checks pass; see the [upgrade Skill](../../.agents/skills/nocobase-app-upgrade/SKILL.md).

`.agents/skills/nocobase-deployment/` covers moving this application from source to a production server: building for the target platform, what the archive does and does not carry, migrations and business data, production configuration, and what to verify afterwards. Read it before building for deployment, and when an application starts in production but does not work.

## Feature structure

A feature with a page and an API touches five places: a migration for the table, a route in `server/routes/`, a page in `client/pages/` declared in `client/routes.ts`, navigation on the page route, and strings in `client/locales/`. A page with children or page-local helpers uses a folder with `index.tsx`; child folders mirror route paths. [Application structure](../../.agents/skills/nocobase-app-development/references/app-structure.md) explains how the runtime composes these pieces, where configuration and its environment variables are declared, and the runtime paths.

## The command line

`pnpm nocobase <topic> <command>` runs this application's CLI; only `pnpm dev`, `pnpm build`, `pnpm start` and the quality scripts are scripts. Read [the command line](../../.agents/skills/nocobase-app-development/references/cli.md) before running a command: `db reset`, `db rollback`, `db redo` and `db repair` refuse to run without `--force` outside a terminal, and that refusal is not something to work around. Commands this application owns live in `cli/commands/`; see [adding an application command](../../.agents/skills/nocobase-app-development/references/commands.md).

For deployment settings, use `pnpm nocobase config get <path> --explain --json` to check the source and revision. Pin `--target file` or `--target store` in scripts and run `pnpm nocobase config check` after a change. Declare fields, defaults and write policies under `server/config/`. The optional Config plugin is excluded from this template.

## Dependencies

Put a package your **server** code (`server/`, `database/`, `cli/`) imports in `dependencies`, and everything your **client** code imports — along with build tooling, tests, and type-only imports — in `devDependencies`. Keep `@nocobase/db` in `dependencies` alongside the database driver. Remove a direct `@nocobase/*` dependency only with `pnpm nocobase package remove` after reviewing its usage. See [where to declare a dependency](../../.agents/skills/nocobase-app-development/references/dependencies.md).

## Plugins

A preinstalled plugin provides Skills before it is registered. Check its Client, Server and CLI registrations before relying on runtime features. See the [plugin lifecycle](../../.agents/skills/nocobase-app-development/references/plugins.md).

**Read a plugin's Skill before building what it already does.** Building a permission system, a notification sender, or a job scheduler by hand when a registered plugin already provides one is the most expensive mistake available here. Register and update plugins with `pnpm nocobase plugin register` and `pnpm nocobase plugin update`; customize a plugin's page through its options or an explicitly registered route component override, never by redeclaring its route. `.agents/skills/` is generated output; never edit a file there. See [plugins](../../.agents/skills/nocobase-app-development/references/plugins.md).

Use `client/overrides/` or `server/overrides/` when taking over a plugin page or API route with `pnpm nocobase plugin eject`. See [plugin overrides](../../.agents/skills/nocobase-app-development/references/plugin-overrides.md).

## Running the application

When reporting or opening this application's address, use the `Local:` URL printed by `pnpm dev`, including the application base path, and never infer it from defaults or Vite's port. See [the development server](../../.agents/skills/nocobase-app-development/references/dev-server.md) for restarts, file watching and developing against another backend.

## Changing the framework structure

`client/routing/`, `client/layouts/`, `client/theme/`, the server entry points, the `package.json` scripts that call `nocobase`, and the tsconfigs are the scaffolding the template provides. It is still this application's own source — it shipped to the user and they may change it — but it is the part the template evolves, so an edit there is what a future upgrade has to reconcile.

Prefer the mechanism the system already provides. Declare a page in `client/routes.ts` and add `navigation` when it needs a menu entry; pages load data through `useApiClient`. A page uses `authz` to restrict access; a plugin page is customized through an option or an override. Before editing the shell to add a menu, check the route and its `navigation` declaration.

When the built-in mechanism genuinely cannot express what is being asked, changing this structure is a legitimate answer — not a last resort to apologize for. Do it deliberately, and leave the next agent enough to work with:

- Comment what you changed and why the built-in path did not fit. On upgrade, an agent reconciling the template's version needs to know whether your change is still needed.
- Record what the next agent needs to know in the matching `.agents/rules/` file, or a new one linked from the [AGENTS.md index](../../AGENTS.md#index), so the guidance describes the application as it actually is without growing this file. If the framework's shared guidance is wrong for every application, update the source `@nocobase/app-skills` package instead of editing its synchronized copy.

## Before you finish

Scope all verification — formatting, lint, type checking, tests, builds and runtime checks — to the affected files, projects, or packages and their affected consumers. Do not run full-application or workspace-wide checks, or an aggregate `pnpm check`, as a routine step after each edit. Before delivering a frontend page, run the whole `pnpm lint` once as required by the [UI baseline](../../.agents/skills/nocobase-app-development/references/frontend/ui-baseline.md#run-before-delivering). Documentation-only changes need formatting and link checks for the changed documents, not type checking, runtime tests, or builds. Report which checks ran, their scope, and any unverified behavior.

Add tests for what you changed — a route's authenticated, unauthenticated, and unauthorized responses; a migration's `up` and `down` against a real database; a page's actual behavior — in `tests/`, never beside the source; browser tests go in `tests/playwright/`. Start page tests from `tests/client/page-harness.test.tsx`, which keeps application hooks real and supplies external responses through the test fixture. See [testing and verification](../../.agents/skills/nocobase-app-development/references/testing.md).
