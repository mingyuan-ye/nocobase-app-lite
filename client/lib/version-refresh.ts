let refreshing = false;

if (import.meta.env.PROD && typeof window !== 'undefined') {
  // Register before the shell and plugins mount their unsaved-change guards.
  window.addEventListener('beforeunload', (event) => {
    if (refreshing) event.stopImmediatePropagation();
  });
}

export function refreshForVersion(): void {
  if (refreshing) return;
  const url = new URL(window.location.href);
  // Force a fresh HTML request across browsers. The new document points to its build's assets.
  url.searchParams.set('_appRefresh', String(Date.now()));
  refreshing = true;
  window.location.replace(url);
}
