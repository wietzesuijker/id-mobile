import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4174/namely-wild/';

export default defineConfig({
  testDir: 'test/web',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: url, trace: 'retain-on-failure', locale: 'en-GB' },
  projects: [
    { name: 'chrome', use: devices['Pixel 7'] },
    // On an http page with a service worker, Playwright's WebKit never answers https requests. test/phone/safari.sh covers offline.
    { name: 'safari', use: { ...devices['iPhone 15'], serviceWorkers: 'block' }, grepInvert: /@offline/ },
  ],
  webServer: { command: 'node test/web/serve.mjs', url, reuseExistingServer: false },
});
