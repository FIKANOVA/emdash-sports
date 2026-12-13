// Render tests for Astro components (`pnpm test` runs this as the
// "components" project). getViteConfig gives Vitest Astro's compiler and
// plugins; the inline config skips astro.config.mjs, so no adapter, EmDash
// integration or font download is involved. EmDash's UI and page helpers
// and astro:assets are replaced with small stand-ins in tests/components/stubs.
import { fileURLToPath } from "node:url";

import { getViteConfig } from "astro/config";

const stub = (file: string) => fileURLToPath(new URL(`./tests/components/stubs/${file}`, import.meta.url));

export default getViteConfig(
	{
		resolve: {
			alias: [
				{ find: /^emdash\/ui$/, replacement: stub("emdash-ui.ts") },
				{ find: /^emdash\/page$/, replacement: stub("emdash-page.ts") },
				{ find: /^astro:assets$/, replacement: stub("astro-assets.ts") },
			],
		},
		test: { name: "components", include: ["tests/components/**/*.test.ts"] },
	},
	{ configFile: false, logLevel: "error", scopedStyleStrategy: "where" },
);
