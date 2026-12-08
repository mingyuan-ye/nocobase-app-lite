let refreshing = false;

export function refreshForVersion(): void {
  if (refreshing) return;
  const url = new URL(window.location.href);
  // Force a fresh HTML request across browsers. The new document points to its build's assets.
  url.searchParams.set('_appRefresh', String(Date.now()));
  refreshing = true;
  // Skip shell and plugin leave guards only for the required upgrade navigation.
  window.addEventListener(
    'beforeunload',
    (event) => event.stopImmediatePropagation(),
    { capture: true, once: true },
  );
  window.location.replace(url);
}
