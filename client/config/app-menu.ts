import type { AppMenuConfig, SidebarMenusConfig } from '@nocobase/app-client';

/**
 * Custom layout for the main application sidebar menu. Leave `undefined` to use the default navigation built from
 * registered application routes (omitting routes marked `navigation.visibility: 'optional'`).
 *
 * Place settings pages in the main sidebar without switching to the settings sidebar. For example:
 * ```ts
 * import { item, remaining, type AppMenuConfig } from '@nocobase/app-client';
 *
 * export const appMenu: AppMenuConfig = [
 *   item('home'),
 *   item('@nocobase/app-plugin-scheduler:schedules'),
 *   remaining(),
 * ];
 * ```
 */
export const appMenu: AppMenuConfig | undefined = undefined;

/**
 * Menus of independent route sidebars: a route declaring `sidebar` in `defineAppRoutes()` (like System settings, with
 * Back above its own menu) shows its children there instead of in the main menu, where it stays one entry. Key each
 * entry by the route's ID (an application route may use its name) and arrange its own subtree with the same primitives
 * as `appMenu`, or give `false` to turn that sidebar off and keep the route with its children in the main sidebar.
 * A sidebar with its own `sidebar.contentLoader` can only be turned off.
 * Leave `undefined` for the default menus, which omit routes marked `navigation.visibility: 'optional'`.
 */
export const sidebarMenus: SidebarMenusConfig | undefined = undefined;
