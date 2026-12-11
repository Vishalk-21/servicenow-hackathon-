import {defineConfig, devices} from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 75000,
  use: {baseURL: 'http://localhost:5179', ...devices['Desktop Chrome'], channel: 'chrome'},
  webServer: [
    {
      command: 'python -m uvicorn --app-dir backend app.main:app --port 8019',
      url: 'http://127.0.0.1:8019/api/v1/ready',
      env: {
        MONGODB_DATABASE: 'carebridge_browser_test',
        DEMO_STAFF_PASSWORD: 'fictional-playwright-password',
        DEMO_STAFF_DEPARTMENT: 'financial',
        CAREBRIDGE_DISABLE_GEMINI: 'true',
      },
    },
    {command: 'npm run dev -- --port 5179 --strictPort --bypass-lock', url: 'http://localhost:5179',
     env: {CAREBRIDGE_PROXY_TARGET: 'http://127.0.0.1:8019', VITE_API_BASE_URL: '/api/v1'}},
  ],
});
