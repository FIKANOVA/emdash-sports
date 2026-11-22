// MS-5: packages/core has no imports from emdash, astro or cloudflare:*.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>("../src/**/*.ts", { query: "?raw", import: "default", eager: true });
const FORBIDDEN = /(?:from\s+|import\s*\(\s*|import\s+)["'](?:emdash|@emdash-cms\/|astro|@astrojs\/|cloudflare:)/;

describe("MS-5 purity", () => {
	it("finds the source files", () => {
		expect(Object.keys(sources).length).toBeGreaterThan(5);
	});

	it.each(Object.entries(sources))("%s imports nothing from emdash, astro or cloudflare:*", (_path, text) => {
		expect(text).not.toMatch(FORBIDDEN);
		// Relative imports only: the core has no runtime dependencies.
		for (const m of text.matchAll(/from\s+["']([^"']+)["']/g)) expect(m[1]?.startsWith(".")).toBe(true);
	});

	it("the check itself catches forbidden imports", () => {
		expect('import { x } from "emdash/plugin";').toMatch(FORBIDDEN);
		expect('import { z } from "astro/zod";').toMatch(FORBIDDEN);
		expect('import { env } from "cloudflare:workers";').toMatch(FORBIDDEN);
		expect('const m = await import("cloudflare:sockets");').toMatch(FORBIDDEN);
	});
});
