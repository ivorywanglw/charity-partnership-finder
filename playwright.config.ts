import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests for the workspace (Place shell). Runs against a production build served by
 * `vite preview`, which needs no Cloudflare account or secrets. Set PLACE_E2E_PORT to use
 * another port. Run with `npx -y pnpm@10.28.0 test:place:e2e`.
 */
const port = Number(process.env.PLACE_E2E_PORT ?? 4173);

export default defineConfig({
	testDir: 'e2e',
	timeout: 60_000,
	expect: { timeout: 15_000 },
	fullyParallel: false,
	workers: 1,
	reporter: process.env.CI ? 'github' : 'list',
	use: {
		baseURL: `http://localhost:${port}`,
		trace: 'retain-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 } } }],
	webServer: {
		command: `npx -y pnpm@10.28.0 build && npx -y pnpm@10.28.0 exec vite preview --port ${port} --strictPort`,
		url: `http://localhost:${port}`,
		reuseExistingServer: false,
		timeout: 180_000,
		stdout: 'ignore',
		stderr: 'pipe'
	}
});
