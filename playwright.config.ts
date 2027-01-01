import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4174/id-mobile/';

export default defineConfig({
  testDir: 'test/web',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { ...devices['Pixel 7'], baseURL: url, trace: 'retain-on-failure', locale: 'en-GB' },
  webServer: { command: 'node test/web/serve.mjs', url, reuseExistingServer: false },
});
