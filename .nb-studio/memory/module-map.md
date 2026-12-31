---
name: Module map
description: Start at the client and server composition points and trace a feature across application and plugin boundaries.
type: project
modified: 2026-12-31
---

Record a path through the application when the ownership of a change is easy to miss.

| Area    | Entry and call path                                                                                     | Responsibility                                                                                                                                                       |
| ------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser | `client/runtime.ts` → `createApplicationRoutes()` in `client/routes.ts` → `client/pages/home/index.tsx` | Load the application homepage. Plugin contributions enter separately through `client/plugins.ts`.                                                                    |
| Server  | `server/runtime.ts` → `server/routes/index.ts` → `server/routes/app-version.ts`                         | Register the application version endpoint. The same runtime loads services from `server/providers/index.ts`.                                                         |
| CLI     | `cli/plugins.ts` → `cli/commands/lib/identity-setup.ts` and `cli/commands/lib/identity-info.ts`         | The local CLI plugin owns the top-level `identity` topic. Ordinary application commands are mounted under `app`, so moving these files there changes the invocation. |

**How to apply:** In a new project, add a row for each business module as it ships. Trace the real page or command through the API to its service and data owner. Include the reason for any unexpected boundary and keep only paths verified against the current project. Link reproducible traps in [[pitfalls]].
