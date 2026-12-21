// Checks on the starter's seed: valid for EmDash, current with its generator,
// collection names matching the plugins' defaults, and fictional data only.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { validateSeed } from "emdash/seed";
import { describe, expect, it } from "vitest";

import { COLLECTIONS, roundRobin, scoreFor } from "../scripts/seed-model.mjs";
import { templateSeed } from "../scripts/template-seed.mjs";
import { seedText } from "../scripts/write-seed.mjs";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, root)), "utf8");

type Entry = { id: string; slug?: string; status?: string; data: Record<string, unknown> };
type Seed = {
	collections: Array<{ slug: string; fields: Array<{ slug: string }> }>;
	content: Record<string, Entry[]>;
};

const seed = JSON.parse(read("seed/seed.json")) as Seed;

function pluginDefaults(name: string): Record<string, unknown> {
	const manifest = JSON.parse(read(`node_modules/@matchsheet/${name}/dist/manifest.json`)) as {
		admin?: { settingsSchema?: Record<string, { default?: unknown }> };
	};
	return Object.fromEntries(
		Object.entries(manifest.admin?.settingsSchema ?? {}).map(([key, value]) => [key, value.default]),
	);
}

describe("template seed", () => {
	it("is valid for EmDash 1.5", () => {
		const result = validateSeed(seed as never);
		expect(result.errors).toEqual([]);
		expect(result.valid).toBe(true);
	});

	it("matches its generator (run `pnpm seed:write` after changing scripts/)", () => {
		expect(read("seed/seed.json")).toBe(seedText(templateSeed()));
	});

	it("creates every collection the plugins read by default", () => {
		const slugs = new Set(seed.collections.map((c) => c.slug));
		const sports = pluginDefaults("sports");
		const matchday = pluginDefaults("matchday");
		for (const value of [
			sports.fixturesCollection,
			sports.teamsCollection,
			sports.competitionsCollection,
			matchday.fixturesCollection,
			matchday.eventsCollection,
			matchday.newsCollection,
			matchday.teamsCollection,
		]) {
			expect(typeof value).toBe("string");
			expect(slugs.has(value as string)).toBe(true);
		}
		for (const slug of Object.values(COLLECTIONS)) expect(slugs.has(slug)).toBe(true);
	});

	it("has the fixture fields the sports plugin documents", () => {
		const fixtures = seed.collections.find((c) => c.slug === COLLECTIONS.fixtures);
		const fields = new Set(fixtures?.fields.map((f) => f.slug));
		for (const field of [
			"competition",
			"season",
			"match_status",
			"home_team",
			"away_team",
			"home_score",
			"away_score",
			"events",
			"date",
			"venue",
		]) {
			expect(fields.has(field)).toBe(true);
		}
	});

	it("references only clubs and competitions that exist", () => {
		const clubs = new Set(seed.content[COLLECTIONS.clubs]?.map((c) => c.slug));
		const competitions = new Set(seed.content[COLLECTIONS.competitions]?.map((c) => c.slug));
		const fixtures = seed.content[COLLECTIONS.fixtures] ?? [];
		// 30 league matches (six clubs, home and away) plus 12 sevens pool matches.
		expect(fixtures.filter((f) => f.data.competition === "westmere-premiership")).toHaveLength(30);
		expect(fixtures.filter((f) => f.data.competition === "westmere-sevens")).toHaveLength(12);
		expect(fixtures).toHaveLength(42);
		for (const f of fixtures) {
			expect(clubs.has(f.data.home_team as string)).toBe(true);
			expect(clubs.has(f.data.away_team as string)).toBe(true);
			expect(competitions.has(f.data.competition as string)).toBe(true);
		}
	});

	it("has one club marked as ours, in a six-club league plus two sevens guests", () => {
		const clubs = seed.content[COLLECTIONS.clubs] ?? [];
		expect(clubs).toHaveLength(8);
		expect(clubs.filter((c) => c.data.is_home_club === true)).toHaveLength(1);
		const league = new Set(
			(seed.content[COLLECTIONS.fixtures] ?? [])
				.filter((f) => f.data.competition === "westmere-premiership")
				.flatMap((f) => [f.data.home_team, f.data.away_team]),
		);
		expect(league.size).toBe(6);
	});

	it("gives every club valid hex colours and a known kit pattern", () => {
		for (const c of seed.content[COLLECTIONS.clubs] ?? []) {
			expect(c.data.primary_colour).toMatch(/^#[0-9A-F]{6}$/i);
			expect(c.data.secondary_colour).toMatch(/^#[0-9A-F]{6}$/i);
			expect(["plain", "hoops", "stripes", "halves"]).toContain(c.data.kit);
		}
	});

	it("puts every sevens match in a pool, four teams per pool", () => {
		const sevens = (seed.content[COLLECTIONS.fixtures] ?? []).filter((f) => f.data.competition === "westmere-sevens");
		const pools = new Map<string, Set<unknown>>();
		for (const f of sevens) {
			const pool = f.data.pool as string;
			expect(pool).toMatch(/^Pool [AB]$/);
			const set = pools.get(pool) ?? new Set();
			set.add(f.data.home_team);
			set.add(f.data.away_team);
			pools.set(pool, set);
		}
		expect([...pools.values()].map((s) => s.size)).toEqual([4, 4]);
	});

	it("gives results scores that agree with their match events", () => {
		for (const f of seed.content[COLLECTIONS.fixtures] ?? []) {
			if (f.data.match_status !== "ft") continue;
			const events = f.data.events as Array<{ type: string; team: "home" | "away" }>;
			expect(events.length).toBeGreaterThan(0);
			expect(f.data.home_score).toBe(scoreFor(events, "home"));
			expect(f.data.away_score).toBe(scoreFor(events, "away"));
		}
	});

	it("schedules each club against every other club home and away", () => {
		const rounds = roundRobin(["a", "b", "c", "d", "e", "f"]);
		expect(rounds).toHaveLength(10);
		const pairs = new Set(rounds.flat().map(([h, a]) => `${h}-${a}`));
		expect(pairs.size).toBe(30);
	});

	it("contains no real club or Nondies names", () => {
		const text = read("seed/seed.json").toLowerCase();
		for (const banned of ["nondescripts", "nondies", "kcb", "kabras", "impala", "mwamba", "quins", "homeboyz", "strathmore", "menengai"]) {
			expect(text).not.toContain(banned);
		}
	});
});

describe("site configuration", () => {
	it("registers the three MatchSheet plugins as sandboxed", () => {
		const config = read("club-config.mjs");
		expect(config).toMatch(/sandboxed:\s*\[sports,\s*matchday,\s*roles\]/);
		expect(config).toContain("sandboxRunner: sandbox()");
	});

	it("declares the Worker Loader binding and no account-specific ids", () => {
		const wrangler = read("wrangler.jsonc");
		expect(wrangler).toContain('"name": "matchsheet-template"');
		expect(wrangler).toMatch(/"worker_loaders":\s*\[\{\s*"binding":\s*"LOADER"\s*\}\]/);
		// Deploy to Cloudflare and `wrangler deploy` create resources without an id.
		expect(wrangler).not.toMatch(/^\s*"(?:database_id|id)":/m);
	});
});
