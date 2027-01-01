const base = `${process.env.EXPO_BASE_URL ?? ''}/`;

/** The first visit loads these before the service worker exists, so they are copied in afterwards. */
async function keepShell() {
  const shell = await caches.open('shell');
  const loaded = performance.getEntriesByType('resource').map((r) => r.name)
    .filter((name) => name.startsWith(location.origin + base) && !name.endsWith('/sw.js'));
  await shell.add(base);
  for (const url of loaded) if (!(await shell.match(url))) await shell.add(url);
  for (const old of await shell.keys())
    if (old.url.includes('/_expo/static/') && !loaded.includes(old.url)) await shell.delete(old);
}

/** Lets the page open without a connection, and asks the browser not to clear its data. */
export function start() {
  if (__DEV__ || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
  void navigator.storage?.persist?.();
  // Offline, the copies from the last visit stand.
  const keep = () => {
    if (navigator.onLine) void navigator.serviceWorker.ready.then(keepShell).catch(() => {});
  };
  if (document.readyState === 'complete') keep();
  else window.addEventListener('load', keep);
}
