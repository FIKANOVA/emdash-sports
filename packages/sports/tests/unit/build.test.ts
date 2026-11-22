// Checks on the sources and on a fresh build of the plugin:
// - MS-10: no hard-coded collection name outside the settings defaults.
// - MS-11 (partly): the plugin builds, and core is bundled in.
// - MS-12: capabilities exactly ["content:read"], no allowedHosts.
// - MS-22: listing metadata for a registry search on "sports".
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { buildPlugin } from "@emdash-cms/plugin-cli";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/settings";

const DEFAULT_NAMES = [
	DEFAULT_SETTINGS.fixturesCollection,
	DEFAULT_SETTINGS.teamsCollection,
	DEFAULT_SETTINGS.competitionsCollection,
];
const quoted = (name: string) => new RegExp(`["'\`]${name}["'\`]`, "g");

const sources = import.meta.glob<string>("../../src/**/*.ts", { query: "?raw", import: "default", eager: true });

describe("MS-10: collection names live only in the settings defaults (sources)", () => {
	it("finds the sources", () => {
		expect(Object.keys(sources).some((p) => p.endsWith("/settings.ts"))).toBe(true);
	});

	it.each(Object.entries(sources).filter(([p]) => !p.endsWith("/settings.ts")))("%s names no collection", (_p, text) => {
		for (const name of DEFAULT_NAMES) expect(text.match(quoted(name))).toBeNull();
	});

	it("settings.ts names each default exactly once", () => {
		const text = Object.entries(sources).find(([p]) => p.endsWith("/settings.ts"))?.[1] ?? "";
		for (const name of DEFAULT_NAMES) expect(text.match(quoted(name))).toHaveLength(1);
	});

	it("the check itself catches a hard-coded name", () => {
		expect('ctx.content.list("fixtures_results")'.match(quoted("fixtures_results"))).toHaveLength(1);
	});
});

describe("built plugin", () => {
	let outDir = "";
	let bundle = "";
	let manifest: Record<string, unknown> = {};
	let wire: Record<string, unknown> = {};

	beforeAll(async () => {
		outDir = await mkdtemp(`${tmpdir()}/matchsheet-sports-build-`);
		const result = await buildPlugin({ dir: new URL("../..", import.meta.url).pathname, outDir });
		bundle = await readFile(result.files.runtime, "utf8");
		wire = JSON.parse(await readFile(result.files.manifestJson, "utf8")) as Record<string, unknown>;
		manifest = result.manifest as unknown as Record<string, unknown>;
	}, 60_000);

	afterAll(async () => {
		if (outDir) await rm(outDir, { recursive: true, force: true });
	});

	it("MS-10: each default collection name appears once in the bundle (the settings defaults)", () => {
		for (const name of DEFAULT_NAMES) expect(bundle.match(quoted(name))).toHaveLength(1);
	});

	it("bundles @matchsheet/core rather than importing it", () => {
		expect(bundle).not.toMatch(/from\s*["']@matchsheet\/core["']/);
		expect(bundle).toContain("rugby-union-15s-league");
		expect(bundle).not.toMatch(/from\s*["']node:/);
	});

	it("MS-12: declares only content:read and no allowed hosts", () => {
		expect(manifest.capabilities).toEqual(["content:read"]);
		expect(manifest.allowedHosts).toEqual([]);
		expect(wire.capabilities).toEqual(["content:read"]);
		expect(wire.allowedHosts).toEqual([]);
	});

	it("MS-22: listing metadata", () => {
		expect(manifest.slug).toBe("sports");
		expect(manifest.name).toBe("MatchSheet Sports");
		expect(manifest.keywords).toEqual(["sports", "rugby", "football", "fixtures", "league table"]);
		expect(String(manifest.description)).toMatch(/any club and sport/);
		expect(String(manifest.description)).toMatch(/results/);
		expect(manifest.license).toBe("MIT");
		expect(manifest.repo).toBe("https://github.com/FIKANOVA/emdash-sports");
		expect(manifest.publisher).toBe("did:plc:replace-with-fikanova-atmosphere-did");
	});

	it("settings schema defaults match DEFAULT_SETTINGS", () => {
		const admin = manifest.admin as { settingsSchema: Record<string, { default?: unknown; options?: Array<{ value: string }> }> };
		for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
			expect(admin.settingsSchema[key]?.default, key).toEqual(value);
		}
		expect(admin.settingsSchema.defaultPack?.options?.map((o) => o.value)).toEqual(["rugby-union-15s", "rugby-sevens", "football"]);
	});

	it("exposes the documented routes and hooks", () => {
		const routes = (wire.routes as Array<string | { name: string }>).map((r) => (typeof r === "string" ? r : r.name));
		expect(routes.sort()).toEqual(["calendar", "config", "ics", "ics-single", "migrate", "overrides", "overrides-list", "standings"]);
		const hooks = (wire.hooks as Array<string | { name: string }>).map((h) => (typeof h === "string" ? h : h.name));
		expect(hooks).toEqual(
			expect.arrayContaining(["content:afterSave", "content:afterDelete", "content:afterPublish", "content:afterUnpublish"]),
		);
	});
});
