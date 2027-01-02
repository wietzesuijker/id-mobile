import { textLanguage } from '../text';

const base = `${process.env.EXPO_BASE_URL ?? ''}/`;

const ours = (entries: PerformanceEntryList) => entries.map((entry) => entry.name)
  .filter((name) => name.startsWith(location.origin + base) && !name.endsWith('/sw.js'));

/** The first visit asks for its files before the service worker exists, so they are copied in afterwards. */
async function keepShell() {
  const shell = await caches.open('shell');
  // Once each: asking for a file is itself reported to the observer below, so a missing one would be asked for without end.
  const tried = new Set<string>();
  const copy = async (url: string) => {
    if (tried.has(url)) return;
    tried.add(url);
    if (!(await shell.match(url))) await shell.add(url);
  };
  const loaded = ours(performance.getEntriesByType('resource'));
  try {
    await shell.add(base);
    for (const url of loaded) await copy(url);
    for (const old of await shell.keys())
      if (old.url.includes('/_expo/static/') && !loaded.includes(old.url)) await shell.delete(old);
  } finally {
    // On a slow line, files asked for before the service worker was there are still on their way.
    let last = Promise.resolve();
    new PerformanceObserver((list) => {
      for (const url of ours(list.getEntries())) last = last.then(() => copy(url)).catch(() => {});
    }).observe({ type: 'resource', buffered: true });
  }
}

/** Says which language the page is in, lets it open without a connection, and asks the browser not to clear its data. */
export function start() {
  document.documentElement.lang = textLanguage;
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
