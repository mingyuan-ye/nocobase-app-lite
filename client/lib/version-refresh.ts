let refreshing = false;

export function isVersionRefresh(): boolean {
  return refreshing;
}

export function refreshForVersion(): void {
  if (refreshing) return;
  const url = new URL(window.location.href);
  // Force a fresh HTML request across browsers. The new document points to its build's assets.
  url.searchParams.set('_appRefresh', String(Date.now()));
  refreshing = true;
  window.location.replace(url);
}
