// Checks on the demo: its seed is current and valid, it reuses the template,
// the reset cron is wired the same way in wrangler.jsonc and the Worker, and
// the demo login's roles config cannot publish or reach site pages.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { validateSeed } from "emdash/seed";
import { describe, expect, it } from "vitest";

import { seedText } from "../../../templates/club/scripts/write-seed.mjs";
import { demoSeed } from "../scripts/demo-seed.mjs";
import { GENERAL_CRON, RESET_CRON } from "../worker/schedule";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, root)), "utf8");

describe("demo seed", () => {
	it("matches its generator (run `pnpm seed:write` after changing it or the template)", () => {
		expect(read("seed/seed.json")).toBe(seedText(demoSeed()));
	});

	it("is valid for EmDash 1.5", () => {
		const result = validateSeed(JSON.parse(read("seed/seed.json")));
		expect(result.errors).toEqual([]);
	});

	it("uses the template's collections unchanged", () => {
		const demo = JSON.parse(read("seed/seed.json"));
		const template = JSON.parse(read("../../templates/club/seed/seed.json"));
		expect(demo.collections).toEqual(template.collections);
	});

	it("has a six-club league, two sevens guests, one senior team and a season of results", () => {
		const seed = demoSeed();
		expect(seed.content.clubs).toHaveLength(8);
		expect(seed.content.competitions.map((c) => c.data.sport)).toEqual(["rugby-union-15s", "rugby-sevens"]);
		expect(seed.content.teams).toHaveLength(1);
		expect(seed.content.teams[0]?.data.level).toBe("senior");
		const fixtures = seed.content.fixtures_results;
		expect(fixtures.filter((f) => f.data.match_status === "ft").length).toBeGreaterThan(0);
		expect(fixtures.filter((f) => f.data.match_status === "upcoming").length).toBeGreaterThan(0);
	});

	it("explains the demo and links to the explanation", () => {
		const seed = demoSeed();
		expect(seed.content.pages.some((p) => p.slug === "about-this-demo")).toBe(true);
		expect(read("astro.config.mjs")).toContain("/about-this-demo");
	});
});

describe("demo Worker", () => {
	it("schedules maintenance and the nightly reset in wrangler.jsonc", () => {
		const wrangler = read("wrangler.jsonc");
		expect(wrangler).toContain(`"crons": ["${GENERAL_CRON}", "${RESET_CRON}"]`);
		expect(wrangler).toContain('"name": "matchsheet-demo-preview"');
		expect(wrangler).toContain('"main": "./worker/index.ts"');
		expect(wrangler).toContain('"database_name": "matchsheet-demo-preview"');
		// The demo has its own database: never a Nondies or other client one.
		for (const other of ["nondies", "my-emdash-site", "fikanova-db", "gesusu"]) expect(wrangler).not.toContain(other);
	});

	it("reads pages from the template instead of copying them", () => {
		expect(read("astro.config.mjs")).toContain("templates/club/src/");
	});
});

describe("demo login roles", () => {
	const config = JSON.parse(read("config/roles.json")) as {
		groups: Array<{ id: string; write: string[]; publish: string[] }>;
		demoAccount: { emdashRole: number; groups: string[] };
	};

	it("uses the Contributor role, which cannot publish or delete others' entries", () => {
		expect(config.demoAccount.emdashRole).toBe(20);
	});

	it("grants saves in a few content collections and no publishing", () => {
		const seedSlugs = new Set(demoSeed().collections.map((c) => c.slug));
		for (const group of config.groups) {
			expect(group.publish).toEqual([]);
			for (const slug of group.write) expect(seedSlugs.has(slug)).toBe(true);
			expect(group.write).not.toContain("pages");
			expect(group.write).not.toContain("clubs");
		}
		for (const id of config.demoAccount.groups) expect(config.groups.some((g) => g.id === id)).toBe(true);
	});
});
