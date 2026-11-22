// migrate.ts: the one-off upgrade from 0.1.x storage (SPEC open question 8).
//
// Two cases are covered:
//
// 1. Same plugin id (the 0.1.x records are in this plugin's own storage):
//    overrides are re-keyed to the 0.2.0 id, which includes season and
//    group. Their data shape is unchanged.
// 2. New plugin id. 0.1.x was installed as "emdash-sports"; this release's
//    slug is "sports", and EmDash namespaces plugin storage by plugin id,
//    so this plugin cannot read the old rows. The operator exports the old
//    `overrides` rows (README, "Upgrading from 0.1") and passes them in
//    `overrides`; they are validated and written here.
//
// The standings cache is derived data, so it is cleared rather than
// converted: the next read recomputes every table with the core engine.
// Running the migration again changes nothing.

import type { StandingsOverride } from "@matchsheet/core";
import type { PluginContext } from "emdash/plugin";
import { isRecord } from "./fixtures";
import { overridesStore } from "./storage";
import { loadAllOverrides, overrideId, parseOverride } from "./overrides";
import { clearStandingsCache } from "./tables";

export const MIGRATION_STATE_KEY = "state:migration-0.2.0";
export const MAX_IMPORT = 1000;

export interface MigrationInput {
	overrides: unknown[];
	dryRun: boolean;
}

export interface MigrationReport {
	dryRun: boolean;
	rekeyed: number;
	imported: number;
	unchanged: number;
	skippedExisting: number;
	invalid: Array<{ source: "stored" | "import"; id: string; errors: string[] }>;
	cacheCleared: number;
	completedAt: string;
}

export function parseMigrationInput(raw: unknown): { input: MigrationInput | null; errors: string[] } {
	const body = raw === undefined || raw === null ? {} : raw;
	if (!isRecord(body)) return { input: null, errors: ["Body must be an object."] };
	let overrides: unknown[] = [];
	if (body.overrides !== undefined) {
		if (!Array.isArray(body.overrides)) return { input: null, errors: ["overrides must be an array."] };
		if (body.overrides.length > MAX_IMPORT) {
			return { input: null, errors: [`At most ${MAX_IMPORT} overrides can be imported in one call.`] };
		}
		overrides = body.overrides;
	}
	const dryRun = body.dryRun === true || body.dryRun === "true";
	return { input: { overrides, dryRun }, errors: [] };
}

/** An exported 0.1.x row is either the record itself or `{ id, data }`. */
function unwrap(item: unknown, index: number): { id: string; data: unknown } {
	if (isRecord(item) && "data" in item && !("teamId" in item)) {
		let data = item.data;
		if (typeof data === "string") {
			try {
				data = JSON.parse(data);
			} catch {
				// Leave it as a string; validation reports it.
			}
		}
		return { id: typeof item.id === "string" ? item.id : `import[${index}]`, data };
	}
	return { id: `import[${index}]`, data: item };
}

export async function runMigration(ctx: PluginContext, input: MigrationInput): Promise<MigrationReport> {
	const report: MigrationReport = {
		dryRun: input.dryRun,
		rekeyed: 0,
		imported: 0,
		unchanged: 0,
		skippedExisting: 0,
		invalid: [],
		cacheCleared: 0,
		completedAt: new Date().toISOString(),
	};

	// 1. Re-key this plugin's own stored overrides.
	const stored = await loadAllOverrides(ctx.storage);
	const known = new Set(stored.map((s) => s.id));
	const puts: Array<{ id: string; data: StandingsOverride }> = [];
	const deletes: string[] = [];
	for (const { id, data } of stored) {
		const { override, errors } = parseOverride(data);
		if (!override) {
			// Left in place: an operator can inspect it; nothing reads it.
			report.invalid.push({ source: "stored", id, errors });
			continue;
		}
		const newId = overrideId(override);
		if (newId === id) {
			report.unchanged++;
			continue;
		}
		if (!known.has(newId)) {
			puts.push({ id: newId, data: override });
			known.add(newId);
		}
		deletes.push(id);
		report.rekeyed++;
	}

	// 2. Import rows exported from a 0.1.x install under another plugin id.
	input.overrides.forEach((item, index) => {
		const { id, data } = unwrap(item, index);
		const { override, errors } = parseOverride(data);
		if (!override) {
			report.invalid.push({ source: "import", id, errors });
			return;
		}
		const newId = overrideId(override);
		if (known.has(newId)) {
			// An override saved on this install is newer than the export.
			report.skippedExisting++;
			return;
		}
		puts.push({ id: newId, data: override });
		known.add(newId);
		report.imported++;
	});

	if (input.dryRun) return report;

	if (puts.length > 0) {
		await overridesStore(ctx.storage).putMany(puts as Array<{ id: string; data: unknown }>);
	}
	if (deletes.length > 0) await overridesStore(ctx.storage).deleteMany(deletes);
	report.cacheCleared = await clearStandingsCache(ctx.storage);
	await ctx.kv.set(MIGRATION_STATE_KEY, report);
	return report;
}
