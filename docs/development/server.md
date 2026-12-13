# Server development

## Server routes and the API document

Every `/api` route follows [HTTP API design](../../.agents/skills/nocobase-app-development/references/http-api.md): camelCase paths, `{ data }` on success, `ApiError` on failure, input validated through `apiValidator()`, and a `describeRoute()` declaration; never write an error body by hand. **Every route owns its own security**: mounting under `/api` authenticates nothing, so install `auth.required()` and an explicit authorization check on the paths the route owns. Scope middleware to those paths, never `router.use('*', ...)`. A public webhook still verifies a signature, timestamp, or one-time state. Keep domain logic in a service under `server/providers/`. See [server routes](../../.agents/skills/nocobase-app-development/references/server-routes.md).

**Learn the available endpoints from the API document instead of reading route sources.** The running application serves it at `<APP_BASE_PATH>/api/swagger`, readable with a signed-in session. Fetch it again after registering a plugin or changing a Collection. See [the API document](../../.agents/skills/nocobase-app-development/references/http-api.md#api-documentation).

## Database

Schema changes are migrations under `database/main/migrations/`; required data is a seed under `database/main/seeds/`. **A migration is immutable history and must be self-contained**: spell out every field, index and constraint, never import an evolving definition, and write `down` as the explicit reverse. Edit an existing migration only while the branch that introduced it is unmerged; once merged, every correction is a new migration. The exported `name` must match the filename. Never edit `database/<connection>/collections/`; it is regenerated. Read [migrations and seeds](../../.agents/skills/nocobase-app-development/references/migrations.md), [database and data access](../../.agents/skills/nocobase-app-development/references/database-and-data.md) and [database connections](../../.agents/skills/nocobase-app-development/references/database-connections.md).

## Standard submissions

Standard Repository writes require an operation key through the registered submission provider. Forms share `useSubmission` across all entries before asynchronous validation; custom effectful APIs explicitly join the receipt transaction. Follow [submission protection](../../.agents/skills/nocobase-app-development/references/submission.md) and [source upgrades](../../.agents/skills/nocobase-app-upgrade/references/submission-upgrade.md). Merge copied source and verify retained customizations on upgrade.
