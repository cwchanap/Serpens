import { defineConfig } from '@playwright/test';

export default defineConfig({
	// `build && preview` takes 2-3 minutes on the slow VM; 60s killed the
	// webServer before the preview port ever opened.
	webServer: { command: 'npm run build && npm run preview', port: 4173, timeout: 300_000 },
	testMatch: '**/*.e2e.{ts,js}',
	timeout: 60_000,
	retries: process.env.CI ? 2 : 0,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list'
});
