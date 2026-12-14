// reset.ts: put the demo back to its seed. Runs from the Worker's scheduled
// handler (RESET_CRON) inside EmDash's runtime, with no request and no user.
//
// 1. For each collection in the seed, entries whose slug is not in the seed
//    (made by demo visitors) are moved to the trash and permanently deleted
//    through EmDash's own handlers, so revisions, search and media usage are
//    cleaned up as they would be in the admin.
// 2. Seed entries a visitor trashed are restored.
// 3. The seed is applied with onConflict "update": every seed entry gets its
//    seed data back and is published again, and site settings and menus are
//    reset. Schema changes are re-applied too.
// 4. MatchSheet Sports' cached tables are cleared (its `migrate` route with
//    no body does this), because seed writes do not run plugin hooks.
// 5. The report lists the seed's collection names as `purgeTags`. Seed
//    writes do not purge cached pages either, so worker/index.ts purges
//    these tags afterwards: every public page reads the clubs collection
//    for the layout, and lists carry their collection's tag, so purging
//    every seed collection empties the page cache.
//
// Before this, worker/index.ts runs demo-sign-in/cleanup.ts, which removes the
// shared demo account, its uploads and its Roles assignments (ending every
// demo session). Not reset: other users, plugin settings and plugin storage
// other than the sports cache (the roles plugin's groups live there, which
// is wanted). See README.md.

import type { EmDashRuntime } from "emdash/middleware";
import { applySeed, loadSeed, type SeedApplyResult } from "emdash/seed";

/** The parts of EmDash's runtime the reset uses; tests pass a fake. */
export type ResetRuntime = Pick<
	EmDashRuntime,
	| "db"
	| "storage"
	| "handleContentRestore"
	| "handleContentDelete"
	| "handleContentPermanentDelete"
	| "handlePluginApiRoute"
>;

/** Seed loading and applying, replaceable in tests. */
export interface ResetDeps {
	loadSeed: typeof loadSeed;
	applySeed: typeof applySeed;
}

/** EmDash content handlers report failure in their result rather than by throwing. */
type HandlerResult = { success: boolean; error?: { message?: string } };

function failure(result: HandlerResult): string | null {
	return result.success ? null : (result.error?.message ?? "failed without a message");
}

interface ContentRow {
	id: string;
	slug: string | null;
	deleted_at: string | null;
}

/** The slice of Kysely this module uses, for content tables EmDash names `ec_<collection>`. */
interface RawDb {
	selectFrom(table: string): {
		select(columns: readonly string[]): { execute(): Promise<ContentRow[]> };
	};
}

export interface ResetReport {
	startedAt: string;
	finishedAt: string;
	removed: Record<string, number>;
	restored: Record<string, number>;
	seed: Pick<SeedApplyResult, "content" | "settings" | "menus"> | null;
	sportsCacheCleared: boolean;
	/** Cache tags to purge once the reset is done: the seed's collection names. */
	purgeTags: string[];
	errors: string[];
}

/** Content-table names come from the seed, but check them before use anyway. */
const COLLECTION_SLUG = /^[a-z][a-z0-9_]{0,63}$/;

export async function resetDemo(
	runtime: ResetRuntime,
	deps: ResetDeps = { loadSeed, applySeed },
): Promise<ResetReport> {
	const report: ResetReport = {
		startedAt: new Date().toISOString(),
		finishedAt: "",
		removed: {},
		restored: {},
		seed: null,
		sportsCacheCleared: false,
		purgeTags: [],
		errors: [],
	};
	const seed = await deps.loadSeed();
	// The runtime's Kysely instance, viewed through the minimal interface above.
	const db = runtime.db as unknown as RawDb;

	for (const [collection, entries] of Object.entries(seed.content ?? {})) {
		if (!COLLECTION_SLUG.test(collection)) {
			report.errors.push(`Skipped collection with an unexpected name: ${collection}`);
			continue;
		}
		const keep = new Set(entries.map((e) => e.slug).filter((s): s is string => typeof s === "string" && s !== ""));
		let rows: ContentRow[] = [];
		try {
			rows = await db.selectFrom(`ec_${collection}`).select(["id", "slug", "deleted_at"]).execute();
		} catch (error) {
			report.errors.push(`${collection}: could not list entries (${String(error)})`);
			continue;
		}
		// Safety net: a seed collection with entries but no usable slugs would
		// make every row look like a visitor's, so nothing is deleted there.
		if (entries.length > 0 && keep.size === 0) {
			report.errors.push(`${collection}: seed entries have no slugs, so nothing was removed`);
			continue;
		}
		for (const row of rows) {
			try {
				if (row.slug && keep.has(row.slug)) {
					if (row.deleted_at) {
						const problem = failure(await runtime.handleContentRestore(collection, row.id));
						if (problem) throw new Error(`restore: ${problem}`);
						report.restored[collection] = (report.restored[collection] ?? 0) + 1;
					}
					continue;
				}
				if (!row.deleted_at) {
					const problem = failure(await runtime.handleContentDelete(collection, row.id));
					if (problem) throw new Error(`trash: ${problem}`);
				}
				const problem = failure(await runtime.handleContentPermanentDelete(collection, row.id));
				if (problem) throw new Error(`permanent delete: ${problem}`);
				report.removed[collection] = (report.removed[collection] ?? 0) + 1;
			} catch (error) {
				report.errors.push(`${collection}/${row.id}: ${String(error)}`);
			}
		}
	}

	try {
		const result = await deps.applySeed(runtime.db, seed, {
			includeContent: true,
			onConflict: "update",
			...(runtime.storage ? { storage: runtime.storage } : {}),
		});
		report.seed = { content: result.content, settings: result.settings, menus: result.menus };
	} catch (error) {
		report.errors.push(`seed: ${String(error)}`);
	}

	try {
		const cleared = await runtime.handlePluginApiRoute(
			"sports",
			"POST",
			"migrate",
			new Request("https://demo.internal/_emdash/api/plugins/sports/migrate", { method: "POST" }),
		);
		report.sportsCacheCleared = cleared.success;
		const problem = failure(cleared);
		if (problem) report.errors.push(`sports cache: ${problem}`);
	} catch (error) {
		report.errors.push(`sports cache: ${String(error)}`);
	}

	report.purgeTags = Object.keys(seed.content ?? {}).filter((collection) => COLLECTION_SLUG.test(collection));
	report.finishedAt = new Date().toISOString();
	return report;
}
