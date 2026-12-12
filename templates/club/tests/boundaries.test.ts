// Where data may be read (SPEC M10): only lib/queries.ts calls EmDash's
// content queries, pages never page through whole collections, components
// never read data, and the layout never queries.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..", "src");

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? files(path) : /\.(astro|ts|mjs)$/.test(name) ? [path] : [];
	});
}

const ALL = files(SRC).map((path) => ({ path: relative(SRC, path), source: readFileSync(path, "utf8") }));
const under = (dir: string) => ALL.filter((f) => f.path.startsWith(`${dir}/`));

describe("data boundaries", () => {
	it("finds the source files", () => {
		expect(under("pages").length).toBeGreaterThan(10);
		expect(under("components").length).toBeGreaterThan(10);
	});

	it("only lib/queries.ts uses getEmDashCollection or getEmDashEntry", () => {
		const offenders = ALL.filter((f) => f.path !== "lib/queries.ts" && /\bgetEmDash(Collection|Entry)\b/.test(f.source)).map((f) => f.path);
		expect(offenders).toEqual([]);
	});

	it("no page imports a whole-collection helper", () => {
		const offenders = under("pages")
			.filter((f) => /\b(listAll|loadFixtures)\b/.test(f.source))
			.map((f) => f.path);
		expect(offenders).toEqual([]);
	});

	it("components import no queries, request loaders or EmDash data functions", () => {
		const offenders = under("components")
			.filter((f) => /from\s+"[./]*lib\/(queries|request)"/.test(f.source.replace(/import type[^;]+;/g, "")) || /\bget(Site|Menu|EmDash)\w*\(/.test(f.source))
			.map((f) => f.path);
		expect(offenders).toEqual([]);
	});

	it("the layout takes the site context and never queries", () => {
		const layout = ALL.find((f) => f.path === "layouts/Base.astro");
		expect(layout).toBeDefined();
		const source = layout?.source ?? "";
		const imports = source.match(/^import .*$/gm) ?? [];
		// Type-only imports are fine; nothing that runs a read.
		const runtime = imports.filter((line) => !line.startsWith("import type"));
		expect(runtime.filter((line) => /from "emdash"|lib\/(queries|request|content)"/.test(line))).toEqual([]);
		expect(source).not.toMatch(/\bget(SiteSettings|Menu|EmDash)\w*\(/);
		expect(source).not.toMatch(/\bawait\b/);
		expect(source).toMatch(/site: SiteContext;/);
	});

	it("view functions are pure: no Astro, no EmDash", () => {
		const offenders = under("lib/view")
			.filter((f) => /from\s+"(astro|astro:[^"]*|emdash[^"]*)"/.test(f.source) || /lib\/(queries|request)|\.\/\.\.\/(queries|request)|"\.\.\/(queries|request)"/.test(f.source))
			.map((f) => f.path);
		expect(offenders).toEqual([]);
	});
});
