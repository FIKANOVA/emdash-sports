// Two Vitest projects, both run by `pnpm test` (no browser needed):
// - unit: helpers, view functions, seed, tokens and boundaries (plain Node);
// - components: render tests through Astro's container API, which need
//   Astro's Vite plugins (vitest.components.config.ts).
// Browser, accessibility and Lighthouse checks live in e2e/ instead.
import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		projects: [{ test: { name: "unit", include: ["tests/*.test.ts"] } }, "./vitest.components.config.ts"],
	},
});
