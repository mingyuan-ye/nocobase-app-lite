# Application development guidelines

This is a NocoBase 3 application. Use the local [development Skill](.agents/skills/nocobase-app-development/SKILL.md) first and follow the [index](#index) for your task. Never use global NocoBase 2 Skills or edit generated `.agents/skills/`. Check [template defaults](TEMPLATE.md) before changing the plugin profile. Keep business examples, demo seeds and compatibility copies out of this template.

## Common commands

- `pnpm install` installs dependencies and syncs Skills. Read the [CLI rules](.agents/skills/nocobase-app-development/references/cli.md) before any `pnpm nocobase` command, including `pnpm nocobase skills sync` for stale Skills. Respect database safety refusals.
- Follow [setup](README.MD#getting-started) before `pnpm dev`. Use the printed `Local:` URL with its base path. Build with `pnpm build` and run with `pnpm start`.
- Start with `pnpm test:changed` for local edits or `pnpm test:changed origin/main` for a branch. Explicitly run tests for files read outside the import graph, e.g. `pnpm test tests/project/agents-md.test.ts` for this guide.
- Scope checks to the change and consumers. When the full Vitest suite is required, run `pnpm test:summary` once before delivery and inspect failures in the indicated log. Keep long output in files. See [test commands](.nb-studio/memory/test-commands.md).

## Where things go

Business code goes in these places. This is where you work, and where you should stay unless the task genuinely requires otherwise:

```text
client/routes.ts          Declare a page route
client/pages/             The page component; a folder when a page has children or files of its own
client/components/        Your components
client/components/ui/     shadcn/ui primitives; add with the CLI, never hand-write or edit
client/hooks/             Hooks shared across features
client/locales/           Every user-visible string; system/ holds the template's copy
client/service-provider.ts Client startup: services that boot with the application
client/overrides/         Pages taken over from plugins; index.ts is generated
server/routes/            HTTP endpoints
server/providers/         Services and their lifecycle
server/overrides/         API routes taken over from plugins or the framework; index.ts is generated
database/main/migrations/      Schema changes
database/main/seeds/           Required initial data
database/main/collections/     Generated Collection artifacts; regenerate, never edit
cli/commands/             Commands this application owns
tests/                    Tests; never beside the source
```

## Coding and submission

- Build in the application by default. Check client, server and CLI plugin registrations and read the relevant plugin Skill before implementing a capability. Keep server runtime imports in `dependencies` and client, test, build and type-only imports in `devDependencies`. Review usage before removing direct NocoBase packages with `pnpm nocobase package remove`.
- Before writing UI, follow the [UI baseline](.agents/skills/nocobase-app-development/references/frontend/ui-baseline.md), including its example, UI Library and delivery checks. Use semantic tokens, localize all copy and declare page access separately from server permissions.
- Secure each API route explicitly. Use the signed-in API document to discover endpoints. Keep migrations self-contained and immutable after merge. Protect submissions with operation keys.
- Configure authorization for each business feature. Provide management pages when enabling configurable capabilities. When actions or workflows move business records between persisted stages, include workflow definitions, diagrams and permission-controlled execution history. Assign business roles to named users through User management by default. Do not use `authenticated:*` or broaden `member` for convenience. A global default role requires an explicit user request, acceptance tests and a permission-protected UI to view recipients, change or remove assignments and trace inherited roles to their sources. Follow the [role assignment rules](docs/development/permissions.md#visible-and-manageable-role-assignments) and run `pnpm exec vitest run tests/server/authorization-assignment-safety.test.ts` after permission initialization changes and before delivery.
- Commit relevant tests with each change. Follow [verification rules](docs/development/application.md#before-you-finish), including full `pnpm lint` once for frontend delivery and formatting and link checks for documentation. Report scope, results and gaps. Keep secrets, logs and local configuration out of commits.
- Read relevant [project memories](.nb-studio/memory/) and verify against the code. Update affected entries with confirmed project knowledge in the same change. Omit task history.

## Index

- [Identity and App Center](.agents/rules/identity-and-appcenter.md) covers login setup and admission.

Read the matching rules before editing. For upgrades, read the upgrade Skill before any change and reconcile the target's instructions. Never overwrite the application with a fresh template.

- [Application](docs/development/application.md) covers structure, plugins, dependencies, CLI, scaffolding changes, upgrades and verification.
- [Frontend](docs/development/frontend.md) covers pages, routes, overlays, components, styling and translations.
- [Server](docs/development/server.md) covers APIs, databases, migrations and submission protection for forms and writes.
- [Settings and permissions](docs/development/permissions.md) applies to every business feature, workflow and role change.
- Use the project [plugin Skill](.agents/skills/nocobase-app-plugin-development/SKILL.md) for local plugins under `packages/`, [upgrade Skill](.agents/skills/nocobase-app-upgrade/SKILL.md) for template or NocoBase upgrades and [deployment Skill](.agents/skills/nocobase-deployment/SKILL.md) before packaging or troubleshooting production.

| Read                                                                   | When                                                                                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [.agents/rules/account-password.md](.agents/rules/account-password.md) | Maintaining user administration, password change or template upgrades that affect those features             |
| [.agents/rules/workspace.md](.agents/rules/workspace.md)               | Adding internal packages or changing workspace development and validation                                    |
| [.agents/rules/components.md](.agents/rules/components.md)             | Adding or changing a component, a shadcn primitive, a UI Library item, or the visual design                  |
| [.agents/rules/shell.md](.agents/rules/shell.md)                       | Changing layouts, the header, sidebar, breadcrumbs, the account menu or loading indicators                   |
| [.agents/rules/build-and-deploy.md](.agents/rules/build-and-deploy.md) | Changing the build, packing a deployment, the Docker image, `CDN_BASE_URL`, or building for another platform |

Keep this entry point within **8 KB**. Move long explanations to `docs/development/`. Put application-specific conventions in `.agents/rules/<topic>.md` and link each here. Link synchronized framework Skills and correct shared guidance upstream in `@nocobase/app-skills`. The size and links are checked by `tests/project/agents-md.test.ts`.
