/**
 * Settings pages that lived outside `/settings` before `defineSystemSettingsRoutes()` mounted them there; the shared router
 * redirects each one. The former rule tabs fell back to Default access when their plugins were absent.
 * Each former prefix keeps working for bookmarks and links, with the rest of the path, the query and the hash. Route
 * definitions reject wildcards, so the redirects are plain router entries; the destination's own guards still apply.
 */
export const SETTINGS_REDIRECTS: readonly (readonly [string, string])[] = [
  // Authentication now manages sign-in methods on one protected settings page.
  ['/settings/authentication/sso', '/settings/authentication'],
  ['/settings/authentication/passkey', '/settings/authentication'],
  ['/settings/authentication/two-factor', '/settings/authentication'],
  ['/settings/sharing-rules', '/settings/default-access'],
  ['/settings/restriction-rules', '/settings/default-access'],
];

/** Where a former settings URL lives now, or `undefined` when it is not one. */
export function settingsRedirectTarget(pathname: string): string | undefined {
  for (const [from, to] of SETTINGS_REDIRECTS) {
    if (pathname === from || pathname.startsWith(`${from}/`))
      return `${to}${pathname.slice(from.length)}`;
  }
  return undefined;
}
