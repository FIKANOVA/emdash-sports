// Unit tests for the nightly reset (worker/reset.ts) with a fake EmDash
// runtime: which rows are permanently deleted, which are restored, which are
// left alone, and that every failure ends up in the report instead of
// stopping the reset.

import type { SeedFile } from "emdash/seed";
import { describe, expect, it } from "vitest";

import { type ResetDeps, type ResetRuntime, resetDemo } from "../worker/reset";

interface Row {
	id: string;
	slug: string | null;
	deleted_at: string | null;
}

type Result = { success: true; data: Record<string, unknown> } | { success: false; error: { code: string; message: string } };

const ok: Result = { success: true, data: {} };
const fail = (message: string): Result => ({ success: false, error: { code: "TEST", message } });

interface FakeOptions {
	tables: Record<string, Row[]>;
	/** Make a handler answer with a failure for one id. */
	failOn?: Partial<Record<"trash" | "purge" | "restore", string>>;
	/** Make listing a table throw. */
	unreadable?: string[];
	sports?: Result;
	seedThrows?: boolean;
}

function fakeRuntime(options: FakeOptions) {
	const calls = {
		trashed: [] as string[],
		purged: [] as string[],
		restored: [] as string[],
		tables: [] as string[],
		seedApplied: 0,
		sportsRoute: [] as string[],
	};
	const runtime = {
		db: {
			selectFrom(table: string) {
				calls.tables.push(table);
				return {
					select: () => ({
						execute: async () => {
							if (options.unreadable?.includes(table)) throw new Error("no such table");
							return options.tables[table] ?? [];
						},
					}),
				};
			},
		},
		storage: null,
		handleContentDelete: async (collection: string, id: string) => {
			calls.trashed.push(`${collection}/${id}`);
			return options.failOn?.trash === id ? fail("locked") : ok;
		},
		handleContentPermanentDelete: async (collection: string, id: string) => {
			calls.purged.push(`${collection}/${id}`);
			return options.failOn?.purge === id ? fail("not in trash") : ok;
		},
		handleContentRestore: async (collection: string, id: string) => {
			calls.restored.push(`${collection}/${id}`);
			return options.failOn?.restore === id ? fail("conflict") : ok;
		},
		handlePluginApiRoute: async (pluginId: string, method: string, path: string) => {
			calls.sportsRoute.push(`${pluginId} ${method} ${path}`);
			return options.sports ?? { success: true };
		},
	};
	const seedResult = {
		content: { created: 0, updated: 3, skipped: 0 },
		settings: { applied: 2 },
		menus: { created: 0, items: 1 },
	};
	const deps = {
		loadSeed: async () => seed,
		applySeed: async () => {
			calls.seedApplied++;
			if (options.seedThrows) throw new Error("disk full");
			return seedResult;
		},
	};
	// The fake implements only what resetDemo calls; the casts say so.
	return {
		runtime: runtime as unknown as ResetRuntime,
		deps: deps as unknown as ResetDeps,
		calls,
	};
}

const seed = {
	version: "1",
	collections: [],
	content: {
		news: [
			{ id: "n1", slug: "season-opener", data: {} },
			{ id: "n2", slug: "new-kit", data: {} },
		],
		fixtures_results: [{ id: "f1", slug: "r1-kestrelmoor-v-copperfold", data: {} }],
	},
} as unknown as SeedFile;

describe("resetDemo", () => {
	it("purges visitor rows, restores trashed seed rows and leaves live seed rows alone", async () => {
		const { runtime, deps, calls } = fakeRuntime({
			tables: {
				ec_news: [
					{ id: "a", slug: "season-opener", deleted_at: null }, // seed, live: untouched
					{ id: "b", slug: "new-kit", deleted_at: "2026-11-21T10:00:00Z" }, // seed, trashed: restored
					{ id: "c", slug: "visitor-story", deleted_at: null }, // visitor, live: trashed then purged
					{ id: "d", slug: "visitor-old", deleted_at: "2026-11-21T11:00:00Z" }, // visitor, trashed: purged only
					{ id: "e", slug: null, deleted_at: null }, // visitor draft without slug: purged
					{ id: "f", slug: "", deleted_at: null }, // empty slug: purged
				],
				ec_fixtures_results: [{ id: "g", slug: "r1-kestrelmoor-v-copperfold", deleted_at: null }],
			},
		});

		const report = await resetDemo(runtime, deps);

		expect(calls.tables).toEqual(["ec_news", "ec_fixtures_results"]);
		expect(calls.trashed).toEqual(["news/c", "news/e", "news/f"]);
		expect(calls.purged).toEqual(["news/c", "news/d", "news/e", "news/f"]);
		expect(calls.restored).toEqual(["news/b"]);
		expect(report.removed).toEqual({ news: 4 });
		expect(report.restored).toEqual({ news: 1 });
		expect(calls.seedApplied).toBe(1);
		expect(report.seed?.content).toEqual({ created: 0, updated: 3, skipped: 0 });
		expect(calls.sportsRoute).toEqual(["sports POST migrate"]);
		expect(report.sportsCacheCleared).toBe(true);
		expect(report.errors).toEqual([]);
		expect(report.finishedAt).not.toBe("");
		// Seed writes purge no cached pages, so the Worker purges these afterwards.
		expect(report.purgeTags).toEqual(["news", "fixtures_results"]);
	});

	it("never deletes a seed slug, even when a visitor edited the entry", async () => {
		const { runtime, deps, calls } = fakeRuntime({
			tables: { ec_news: [{ id: "a", slug: "season-opener", deleted_at: null }] },
		});
		await resetDemo(runtime, deps);
		expect(calls.trashed).toEqual([]);
		expect(calls.purged).toEqual([]);
	});

	it("records handler failures, does not count them, and carries on", async () => {
		const { runtime, deps, calls } = fakeRuntime({
			tables: {
				ec_news: [
					{ id: "b", slug: "new-kit", deleted_at: "2026-11-21T10:00:00Z" },
					{ id: "c", slug: "visitor-story", deleted_at: null },
					{ id: "d", slug: "visitor-old", deleted_at: "2026-11-21T11:00:00Z" },
					{ id: "x", slug: "visitor-three", deleted_at: null },
				],
			},
			failOn: { restore: "b", trash: "c", purge: "d" },
			sports: { success: false, error: { code: "TEST", message: "storage busy" } },
		});

		const report = await resetDemo(runtime, deps);

		// A row that could not be trashed is not purged.
		expect(calls.purged).toEqual(["news/d", "news/x"]);
		expect(report.removed).toEqual({ news: 1 });
		expect(report.restored).toEqual({});
		expect(report.errors).toEqual([
			"news/b: Error: restore: conflict",
			"news/c: Error: trash: locked",
			"news/d: Error: permanent delete: not in trash",
			"sports cache: storage busy",
		]);
		expect(report.sportsCacheCleared).toBe(false);
		expect(calls.seedApplied).toBe(1);
	});

	it("skips a collection it cannot list and still applies the seed", async () => {
		const { runtime, deps, calls } = fakeRuntime({
			tables: { ec_fixtures_results: [{ id: "z", slug: "visitor-match", deleted_at: null }] },
			unreadable: ["ec_news"],
		});
		const report = await resetDemo(runtime, deps);
		expect(report.errors).toHaveLength(1);
		expect(report.errors[0]).toMatch(/^news: could not list entries/);
		expect(calls.purged).toEqual(["fixtures_results/z"]);
		expect(calls.seedApplied).toBe(1);
	});

	it("reports a seed failure instead of throwing", async () => {
		const { runtime, deps } = fakeRuntime({ tables: {}, seedThrows: true });
		const report = await resetDemo(runtime, deps);
		expect(report.seed).toBeNull();
		expect(report.errors).toEqual(["seed: Error: disk full"]);
	});

	it("refuses to delete in a seed collection whose entries have no slugs", async () => {
		const noSlugs = { version: "1", collections: [], content: { news: [{ id: "n1", data: {} }] } } as unknown as SeedFile;
		const { runtime, deps, calls } = fakeRuntime({
			tables: { ec_news: [{ id: "a", slug: "anything", deleted_at: null }] },
		});
		const report = await resetDemo(runtime, { ...deps, loadSeed: async () => noSlugs });
		expect(calls.purged).toEqual([]);
		expect(report.errors).toEqual(["news: seed entries have no slugs, so nothing was removed"]);
	});

	it("rejects collection names that are not safe table names", async () => {
		const odd = { version: "1", collections: [], content: { "news; drop": [{ id: "n1", slug: "s", data: {} }] } } as unknown as SeedFile;
		const { runtime, deps, calls } = fakeRuntime({ tables: {} });
		const report = await resetDemo(runtime, { ...deps, loadSeed: async () => odd });
		expect(calls.tables).toEqual([]);
		expect(report.errors[0]).toMatch(/unexpected name/);
		expect(report.purgeTags).toEqual([]);
	});
});

describe("demo seed and reset together", () => {
	it("every entry in the real demo seed has a unique slug, so the reset keeps it", async () => {
		const { demoSeed } = await import("../scripts/demo-seed.mjs");
		const real = demoSeed() as { content: Record<string, Array<{ slug?: string }>> };
		for (const [collection, entries] of Object.entries(real.content)) {
			const slugs = entries.map((e) => e.slug);
			for (const slug of slugs) expect(typeof slug === "string" && slug !== "", `${collection} entry without slug`).toBe(true);
			expect(new Set(slugs).size, `${collection} has duplicate slugs`).toBe(slugs.length);
		}
	});

	it("purges the clubs collection, which every cached page carries as a tag", async () => {
		const { demoSeed } = await import("../scripts/demo-seed.mjs");
		const real = demoSeed() as SeedFile;
		const { runtime, deps } = fakeRuntime({ tables: {} });
		const report = await resetDemo(runtime, { ...deps, loadSeed: async () => real });
		expect(report.purgeTags).toContain("clubs");
		expect(report.purgeTags).toEqual(Object.keys(real.content ?? {}));
	});
});
