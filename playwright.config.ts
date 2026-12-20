import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 35_000,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    { command: 'node tests/provider.mjs', url: 'http://127.0.0.1:3419/health', timeout: 30_000 },
    {
      command: 'node -r dotenv/config -r ts-node/register/transpile-only src/main.ts',
      cwd: './apps/api',
      url: 'http://127.0.0.1:3418/api/v1/news/status',
      env: { PORT: '3418', NEWS_MODE: 'demo', AI_BASE_URL: 'http://127.0.0.1:3419/v1', AI_API_KEY: 'test-token', AI_MODEL: 'newsroom-test', AI_API_STYLE: 'auto' },
      timeout: 60_000,
    },
    {
      command: 'npm run dev -w @newsroom/web -- --port 5174',
      url: 'http://127.0.0.1:5174/',
      env: { NEWSROOM_API_ORIGIN: 'http://127.0.0.1:3418' },
      timeout: 60_000,
    },
  ],
});
