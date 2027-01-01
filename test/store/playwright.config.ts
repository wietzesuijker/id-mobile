import base from '../../playwright.config';
import { defineConfig } from '@playwright/test';

/** Google Play wants phone screenshots no taller than twice their width. */
export default defineConfig({
  ...base,
  testDir: '.',
  fullyParallel: false,
  retries: 1,
  projects: [{ name: 'store' }],
  use: { baseURL: base.use?.baseURL, locale: 'en-US', viewport: { width: 360, height: 720 }, deviceScaleFactor: 3 },
  webServer: { ...base.webServer, cwd: '../..' } as typeof base.webServer,
});
