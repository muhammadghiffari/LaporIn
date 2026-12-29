import { defineConfig } from '@playwright/test';

process.env.E2E_PASSWORD ??= 'uji-coba-123'; // akun fiktif di database sementara

export default defineConfig({
  testDir: 'e2e',
  workers: 1, // satu database untuk semua test
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://localhost:3010',
    locale: 'id-ID',
    // Di Windows memakai Edge yang sudah ada; di CI memakai Chromium dari Playwright.
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    screenshot: 'only-on-failure',
  },
  webServer: [
    { command: 'node e2e/backend.js', url: 'http://127.0.0.1:3011/api/health', timeout: 60_000, reuseExistingServer: !process.env.CI },
    {
      command: 'npx next build && npx next start -p 3010',
      url: 'http://localhost:3010/login',
      timeout: 240_000,
      reuseExistingServer: !process.env.CI,
      env: { NEXT_PUBLIC_API_URL: 'http://127.0.0.1:3011' },
    },
  ],
});
