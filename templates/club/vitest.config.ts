// Two Vitest projects, both run by `pnpm test` (no browser needed):
// - unit: helpers, view functions, seed, tokens and boundaries (plain Node).
//   The colour checks try 4,096 club colours, so slow machines need longer
//   than the default 5 seconds;
// - components: render tests through Astro's container API, which need
//   Astro's Vite plugins (vitest.components.config.ts).
// Browser, accessibility and Lighthouse checks live in e2e/ instead.
import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		projects: [{ test: { name: "unit", include: ["tests/*.test.ts"], testTimeout: 30_000 } }, "./vitest.components.config.ts"],
	},
});
