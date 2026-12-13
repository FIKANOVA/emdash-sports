// Browser checks for the club starter (SPEC MS-29): every main page at 360
// and 1440px wide, in light and dark. Kept apart from the Vitest unit and
// render tests so `pnpm test` needs no browser.
//
//   pnpm build && pnpm test:e2e         # local production build
//   BASE_URL=https://… pnpm test:e2e    # a deployed preview instead
import { defineConfig, devices } from "@playwright/test";

import { BASE_URL } from "./pages.mjs";

const ownServer = !process.env.BASE_URL;
const desktop = devices["Desktop Chrome"];

export default defineConfig({
	testDir: ".",
	testMatch: "*.spec.ts",
	outputDir: "../test-results",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	// No retries: a flaky page is a finding, not noise.
	retries: 0,
	workers: process.env.CI ? 2 : undefined,
	reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "../playwright-report" }]] : "list",
	use: {
		baseURL: BASE_URL,
		trace: "retain-on-failure",
	},
	projects: [
		{ name: "360 light", use: { ...desktop, viewport: { width: 360, height: 800 }, colorScheme: "light" } },
		{ name: "360 dark", use: { ...desktop, viewport: { width: 360, height: 800 }, colorScheme: "dark" } },
		{ name: "1440 light", use: { ...desktop, viewport: { width: 1440, height: 900 }, colorScheme: "light" } },
		{ name: "1440 dark", use: { ...desktop, viewport: { width: 1440, height: 900 }, colorScheme: "dark" } },
	],
	...(ownServer
		? {
				webServer: {
					command: "node e2e/serve.mjs",
					cwd: "..",
					url: `${BASE_URL}/`,
					reuseExistingServer: !process.env.CI,
					// The first run seeds the local database through astro dev.
					timeout: 300_000,
					stdout: "pipe",
				},
			}
		: {}),
});
