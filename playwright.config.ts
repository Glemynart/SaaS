import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);
const webPort = process.env.PLAYWRIGHT_WEB_PORT ?? '3000';
const apiPort = process.env.PLAYWRIGHT_API_PORT ?? '4000';
const webUrl = process.env.PLAYWRIGHT_WEB_URL ?? `http://127.0.0.1:${webPort}`;
const apiUrl = process.env.PLAYWRIGHT_API_URL ?? `http://127.0.0.1:${apiPort}`;
const mailSinkUrl = process.env.PLAYWRIGHT_MAIL_SINK_URL ?? 'http://127.0.0.1:8025';
// The Playwright process may receive a narrowly scoped disposable fixture URL.
// Never pass that setup credential to app or mail-sink processes.
const webServerEnv = { H2_FIXTURE_DATABASE_URL: '', H2_ADMIN_DATABASE_URL: '' };
// Reuse a local API only when explicitly requested; E2E requires isolated SMTP config.
const reuseExistingServer = !isCI && process.env.PLAYWRIGHT_REUSE_EXISTING_SERVER === 'true';
const useExternalServers = process.env.PLAYWRIGHT_EXTERNAL_SERVERS === 'true';
const webServers = [
  {
    command: 'node e2e/mail-sink.mjs',
    url: `${mailSinkUrl}/health`,
    env: webServerEnv,
    timeout: 30_000,
    reuseExistingServer,
  },
  {
    command: 'pnpm --filter @saas/api start:prod',
    url: `${apiUrl}/health`,
    env: {
      ...webServerEnv,
      APP_ENVIRONMENT: 'test',
      NODE_ENV: 'test',
      PORT: apiPort,
      FRONTEND_URL: webUrl,
      API_URL: apiUrl,
      NEXT_PUBLIC_API_URL: apiUrl,
      EMAIL_FROM: 'no-reply@example.test',
      EMAIL_FROM_NAME: 'La Oficina Nítida E2E',
      EMAIL_SMTP_HOST: '127.0.0.1',
      EMAIL_SMTP_PORT: '1025',
      EMAIL_SMTP_USER: 'e2e-user',
      EMAIL_SMTP_PASSWORD: 'e2e-password',
      EMAIL_SMTP_SECURE: 'false',
      EMAIL_SMTP_REQUIRE_TLS: 'false',
    },
    timeout: 120_000,
    reuseExistingServer,
  },
  {
    command: `pnpm --filter @saas/web exec next start -H 127.0.0.1 -p ${webPort}`,
    url: `${webUrl}/login`,
    env: {
      ...webServerEnv,
      CI: process.env.CI ?? '',
      E2E_DIAGNOSTICS: process.env.E2E_DIAGNOSTICS ?? '',
      PORT: webPort,
      HOSTNAME: '127.0.0.1',
      API_URL: apiUrl,
      NEXT_PUBLIC_API_URL: apiUrl,
    },
    timeout: 120_000,
    reuseExistingServer,
  },
];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: 1,
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? 'test-results',
  reporter: isCI
    ? [['line'], ['html', { outputFolder: 'playwright-report', open: 'never' }]]
    : 'list',
  use: {
    baseURL: webUrl,
    ignoreHTTPSErrors: process.env.PLAYWRIGHT_IGNORE_HTTPS_ERRORS === 'true',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  ...(!useExternalServers ? { webServer: webServers } : {}),
});
