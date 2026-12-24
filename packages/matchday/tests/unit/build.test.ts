// Checks on the sources and on a fresh build of the plugin:
// - MS-10: no hard-coded collection name or topic outside the settings defaults.
// - MS-11 (partly): the plugin builds without Node built-ins or zod.
// - MS-12: capabilities exactly ["content:read", "email:send"], no allowedHosts.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { buildPlugin } from "@emdash-cms/plugin-cli";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/settings";

/** Collection names and topic ids that only settings.ts may contain. */
const DEFAULT_NAMES = [
	...new Set([
		DEFAULT_SETTINGS.fixturesCollection,
		DEFAULT_SETTINGS.eventsCollection,
		DEFAULT_SETTINGS.newsCollection,
		DEFAULT_SETTINGS.teamsCollection,
		DEFAULT_SETTINGS.competitionsCollection,
		DEFAULT_SETTINGS.fixtureTopic,
		DEFAULT_SETTINGS.eventTopic,
		DEFAULT_SETTINGS.newsTopic,
	]),
];
const quoted = (name: string) => new RegExp(`["'\`]${name}["'\`]`, "g");
const count = (text: string, name: string) => text.match(quoted(name))?.length ?? 0;

const sources = import.meta.glob<string>("../../src/**/*.ts", { query: "?raw", import: "default", eager: true });
const settingsSource = Object.entries(sources).find(([p]) => p.endsWith("/settings.ts"))?.[1] ?? "";

describe("MS-10: collection names and topics live only in the settings defaults (sources)", () => {
	it("finds the sources", () => {
		expect(Object.keys(sources).length).toBeGreaterThan(5);
		expect(settingsSource).not.toBe("");
	});

	it.each(Object.entries(sources).filter(([p]) => !p.endsWith("/settings.ts")))("%s names no collection or topic", (_p, text) => {
		for (const name of DEFAULT_NAMES) expect(count(text, name), name).toBe(0);
	});

	it("settings.ts names each default", () => {
		for (const name of DEFAULT_NAMES) expect(count(settingsSource, name), name).toBeGreaterThan(0);
	});

	it("the check itself catches a hard-coded name", () => {
		expect(count('ctx.content.list("fixtures_results")', "fixtures_results")).toBe(1);
	});
});

describe("built plugin", () => {
	let outDir = "";
	let bundle = "";
	let manifest: Record<string, unknown> = {};
	let wire: Record<string, unknown> = {};

	beforeAll(async () => {
		outDir = await mkdtemp(`${tmpdir()}/matchsheet-matchday-build-`);
		const result = await buildPlugin({ dir: new URL("../..", import.meta.url).pathname, outDir });
		bundle = await readFile(result.files.runtime, "utf8");
		wire = JSON.parse(await readFile(result.files.manifestJson, "utf8")) as Record<string, unknown>;
		manifest = result.manifest as unknown as Record<string, unknown>;
	}, 60_000);

	afterAll(async () => {
		if (outDir) await rm(outDir, { recursive: true, force: true });
	});

	it("MS-10: each default name appears in the bundle only as often as in settings.ts", () => {
		for (const name of DEFAULT_NAMES) expect(count(bundle, name), name).toBe(count(settingsSource, name));
	});

	it("has no Node built-ins, zod or unbundled workspace imports", () => {
		expect(bundle).not.toMatch(/from\s*["']node:/);
		expect(bundle).not.toMatch(/from\s*["'](astro\/)?zod["']/);
		expect(bundle).not.toMatch(/from\s*["']@matchsheet\/core["']/);
	});

	it("MS-12: declares only content:read and email:send, and no allowed hosts", () => {
		expect(manifest.capabilities).toEqual(["content:read", "email:send"]);
		expect(manifest.allowedHosts).toEqual([]);
		expect(wire.capabilities).toEqual(["content:read", "email:send"]);
		expect(wire.allowedHosts).toEqual([]);
	});

	it("listing metadata", () => {
		expect(manifest.slug).toBe("matchday");
		expect(manifest.name).toBe("MatchSheet Matchday");
		expect(manifest.license).toBe("MIT");
		expect(manifest.repo).toBe("https://github.com/FIKANOVA/emdash-sports");
		expect(manifest.publisher).toBe("did:plc:ekkmne66msf7uy7pwxu2i5e3");
		expect((manifest.keywords as string[]).length).toBeLessThanOrEqual(5);
	});

	it("settings schema defaults match DEFAULT_SETTINGS, and the cron secret is a secret field", () => {
		const admin = manifest.admin as { settingsSchema: Record<string, { type: string; default?: unknown }> };
		for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
			expect(admin.settingsSchema[key]?.default, key).toEqual(value);
		}
		expect(admin.settingsSchema.cronSecret?.type).toBe("secret");
	});

	it("exposes the documented routes and hooks", () => {
		const routes = (wire.routes as Array<string | { name: string }>).map((r) => (typeof r === "string" ? r : r.name));
		expect(routes.sort()).toEqual(
			[
				"account",
				"account/request-link",
				"account/update",
				"admin/settings",
				"cron-trigger",
				"push/subscribe",
				"signup",
				"subscribe",
				"unsubscribe",
				"verify",
			].sort(),
		);
		const hooks = (wire.hooks as Array<string | { name: string }>).map((h) => (typeof h === "string" ? h : h.name));
		expect(hooks).toEqual(expect.arrayContaining(["plugin:activate", "cron", "content:afterPublish"]));
	});
});
