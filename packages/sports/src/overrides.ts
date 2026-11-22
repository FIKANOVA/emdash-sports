// overrides.ts: editor-entered standings rows, kept in plugin storage.
//
// The stored shape is the 0.1.x shape, which core's StandingsOverride
// accepts unchanged (core API.md, "StandingsOverride"). 0.2.0 changes only
// the storage id, which now includes season and group so two seasons of
// one competition no longer overwrite each other's override for a team.

import type { OverrideRowData, StandingsOverride } from "@matchsheet/core";
import { isRecord, toNum } from "./fixtures";
import { overridesStore, type Storage } from "./storage";


const ROW_FIELDS = [
	"played",
	"won",
	"drawn",
	"lost",
	"pointsFor",
	"pointsAgainst",
	"pointsDiff",
	"bonus",
	"points",
] as const;

const MAX_TEXT = 200;

function text(value: unknown, field: string, errors: string[], required: boolean): string | null {
	if (value === null || value === undefined || value === "") {
		if (required) errors.push(`${field} is required.`);
		return null;
	}
	if (typeof value !== "string" && typeof value !== "number") {
		errors.push(`${field} must be text.`);
		return null;
	}
	const s = String(value).trim();
	if (s.length > MAX_TEXT) {
		errors.push(`${field} must be at most ${MAX_TEXT} characters.`);
		return null;
	}
	return s === "" ? null : s;
}

/** Validate a full override row. Missing `pointsDiff` is derived. */
export function parseRow(raw: unknown, errors: string[]): OverrideRowData | null {
	if (!isRecord(raw)) {
		errors.push("row must be an object.");
		return null;
	}
	const out: Record<string, number> = {};
	for (const field of ROW_FIELDS) {
		let n = toNum(raw[field]);
		if (n === null && field === "pointsDiff" && out.pointsFor !== undefined && out.pointsAgainst !== undefined) {
			n = out.pointsFor - out.pointsAgainst;
		}
		if (n === null && field === "bonus") n = 0;
		if (n === null || !Number.isInteger(n) || Math.abs(n) > 1_000_000) {
			errors.push(`row.${field} must be a whole number.`);
			continue;
		}
		out[field] = n;
	}
	if (errors.length > 0) return null;
	const row = out as unknown as OverrideRowData;
	if (isRecord(raw.counts)) {
		const counts: Record<string, number> = {};
		for (const [k, v] of Object.entries(raw.counts)) {
			const n = toNum(v);
			if (n !== null && Number.isInteger(n) && n >= 0 && k.length <= 64) counts[k] = n;
		}
		row.counts = counts;
	}
	return row;
}

/** Validate an override record (route input or a stored 0.1.x record). */
export function parseOverride(raw: unknown): { override: StandingsOverride | null; errors: string[] } {
	const errors: string[] = [];
	if (!isRecord(raw)) return { override: null, errors: ["override must be an object."] };
	const competition = text(raw.competition, "competition", errors, true);
	const teamId = text(raw.teamId, "teamId", errors, true);
	const teamName = text(raw.teamName, "teamName", errors, false);
	const season = text(raw.season, "season", errors, false);
	const group = text(raw.group, "group", errors, false);
	const row = parseRow(raw.row, errors);
	if (errors.length > 0 || !competition || !teamId || !row) return { override: null, errors };
	return { override: { competition, teamId, teamName, season, group, row }, errors };
}

/** The identifying fields of an override, for deletes. */
export function parseOverrideKey(raw: Record<string, unknown>): {
	key: Pick<StandingsOverride, "competition" | "teamId" | "season" | "group"> | null;
	errors: string[];
} {
	const errors: string[] = [];
	const competition = text(raw.competition, "competition", errors, true);
	const teamId = text(raw.teamId, "teamId", errors, true);
	const season = text(raw.season, "season", errors, false);
	const group = text(raw.group, "group", errors, false);
	if (errors.length > 0 || !competition || !teamId) return { key: null, errors };
	return { key: { competition, teamId, season, group }, errors };
}

/** Storage id: one override per team per competition, season and group. */
export function overrideId(o: Pick<StandingsOverride, "competition" | "teamId" | "season" | "group">): string {
	return [o.competition, o.season ?? "*", o.group ?? "*", o.teamId].join("::");
}

/** Every stored override, following cursors (storage pages are at most 100). */
export async function loadAllOverrides(storage: Storage): Promise<Array<{ id: string; data: unknown }>> {
	const out: Array<{ id: string; data: unknown }> = [];
	let cursor: string | undefined;
	for (let page = 0; page < 100; page++) {
		const result = await overridesStore(storage).query({ limit: 100, ...(cursor ? { cursor } : {}) });
		out.push(...result.items);
		if (!result.hasMore || !result.cursor) break;
		cursor = result.cursor;
	}
	return out;
}

/**
 * Does an override apply to a table slice? Keeps 0.1.x behaviour for
 * overrides saved without a season or group (they apply to every season
 * and group of their competition) and limits newer, scoped ones.
 */
export function overrideApplies(
	o: StandingsOverride,
	slice: { competition: string; season: string | null; group: string | null },
	canon: (value: string) => string,
): boolean {
	if (canon(o.competition) !== slice.competition) return false;
	if (o.season && slice.season !== null && o.season !== slice.season) return false;
	if (o.season && slice.season === null) return false;
	if (o.group && slice.group !== null && o.group !== slice.group) return false;
	return true;
}
