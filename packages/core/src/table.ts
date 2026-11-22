// table.ts: league table computation with ordered tie-breakers and manual
// override rows. Ported from packages/sports/src/standings.ts
// (computeStandingsWithScheme) and generalised over sport packs.

import type { EventCounts, Match, MatchSummary, StandingRow, StandingsOverride, TableSlice, TeamRef } from "./model";
import { countOf, type PointsScheme, type SportPack, type TieBreaker } from "./pack";
import { bonusPoints, resultPoints, summariseMatch } from "./score";

export interface ComputeTableOptions {
	/** A scheme object, or the id of one of the pack's schemes. Defaults to the pack's default scheme. */
	scheme?: PointsScheme | string;
	/**
	 * Editor-corrected rows. Each replaces the computed row for its team.
	 * The caller selects the overrides for the slice (see `inSlice`).
	 */
	overrides?: readonly StandingsOverride[];
	/** Replaces the pack's tie-breakers. */
	tieBreakers?: readonly TieBreaker[];
}

/** Find a pack scheme by id, or the pack's default when no id is given. Throws on an unknown id. */
export function resolveScheme(pack: SportPack, scheme?: PointsScheme | string): PointsScheme {
	if (scheme && typeof scheme !== "string") return scheme;
	const id = scheme ?? pack.defaultSchemeId;
	const found = pack.pointsSchemes.find((s) => s.id === id);
	if (!found) throw new Error(`Sport pack "${pack.id}" has no points scheme "${id}"`);
	return found;
}

/** True when an item belongs to a slice. An undefined slice field matches anything. */
export function inSlice(
	item: { competition: string; season?: string | null; group?: string | null },
	slice: TableSlice,
): boolean {
	if (slice.competition !== undefined && item.competition !== slice.competition) return false;
	if (slice.season !== undefined && (item.season ?? null) !== slice.season) return false;
	if (slice.group !== undefined && (item.group ?? null) !== slice.group) return false;
	return true;
}

function emptyRow(team: TeamRef): StandingRow {
	return {
		team,
		played: 0,
		won: 0,
		drawn: 0,
		lost: 0,
		pointsFor: 0,
		pointsAgainst: 0,
		pointsDiff: 0,
		bonus: 0,
		points: 0,
		counts: {},
	};
}

function addCounts(target: EventCounts, source: EventCounts): void {
	for (const [type, n] of Object.entries(source)) target[type] = (target[type] ?? 0) + n;
}

/**
 * Compute a table from matches. Only full-time matches with both teams and
 * a result count; the caller passes the matches for one slice (see
 * `inSlice`). Rows are ranked by the pack's tie-breakers.
 */
export function computeTable(pack: SportPack, matches: readonly Match[], options: ComputeTableOptions = {}): StandingRow[] {
	const scheme = resolveScheme(pack, options.scheme);
	const table = new Map<string, StandingRow>();
	const ensure = (t: TeamRef): StandingRow => {
		let row = table.get(t.id);
		if (!row) {
			row = emptyRow(t);
			table.set(t.id, row);
		}
		return row;
	};

	const summaries: MatchSummary[] = [];
	for (const m of matches) {
		const s = summariseMatch(pack, m);
		if (!s) continue;
		summaries.push(s);
		for (const side of ["home", "away"] as const) {
			const own = s[side];
			const other = s[side === "home" ? "away" : "home"];
			const row = ensure(own.team);
			row.played++;
			row.pointsFor += own.score;
			row.pointsAgainst += other.score;
			if (own.outcome === "win") row.won++;
			else if (own.outcome === "draw") row.drawn++;
			else row.lost++;
			const bonus = bonusPoints(scheme, s, side);
			row.bonus += bonus;
			row.points += resultPoints(scheme, own.outcome) + bonus;
			addCounts(row.counts, own.counts);
		}
	}
	for (const r of table.values()) r.pointsDiff = r.pointsFor - r.pointsAgainst;

	for (const o of options.overrides ?? []) {
		const team = table.get(o.teamId)?.team ?? { id: o.teamId, name: o.teamName ?? o.teamId };
		const { counts, ...numbers } = o.row;
		table.set(o.teamId, { team, ...numbers, counts: { ...(counts ?? {}) }, isOverride: true });
	}

	return rankRows([...table.values()], options.tieBreakers ?? pack.tieBreakers, { scheme, summaries });
}

/** Context some tie-breakers need. */
export interface RankContext {
	scheme: PointsScheme;
	/** Summaries of the matches the table was built from; needed for head to head. */
	summaries: readonly MatchSummary[];
}

/** Head-to-head table points for each of `teamIds`, from matches played only among them. */
export function headToHeadPoints(teamIds: ReadonlySet<string>, ctx: RankContext): Map<string, number> {
	const points = new Map<string, number>();
	for (const id of teamIds) points.set(id, 0);
	for (const s of ctx.summaries) {
		if (!teamIds.has(s.home.team.id) || !teamIds.has(s.away.team.id)) continue;
		for (const side of ["home", "away"] as const) {
			const own = s[side];
			const earned = resultPoints(ctx.scheme, own.outcome) + bonusPoints(ctx.scheme, s, side);
			points.set(own.team.id, (points.get(own.team.id) ?? 0) + earned);
		}
	}
	return points;
}

/**
 * Sort key for one tie-breaker over a tied group: larger sorts first.
 * "name" is handled separately (ascending text).
 */
function numericKeys(tb: TieBreaker, group: readonly StandingRow[], ctx: RankContext | undefined): Map<StandingRow, number> {
	const keys = new Map<StandingRow, number>();
	if (tb.kind === "headToHead") {
		const h2h = ctx ? headToHeadPoints(new Set(group.map((r) => r.team.id)), ctx) : new Map<string, number>();
		for (const r of group) keys.set(r, h2h.get(r.team.id) ?? 0);
		return keys;
	}
	for (const r of group) {
		let k = 0;
		if (tb.kind === "points") k = r.points;
		else if (tb.kind === "difference") k = r.pointsDiff;
		else if (tb.kind === "scored") k = r.pointsFor;
		else if (tb.kind === "wins") k = r.won;
		else if (tb.kind === "eventCount") k = countOf(r.counts, tb.eventType);
		keys.set(r, k);
	}
	return keys;
}

/**
 * Rank rows by ordered tie-breakers. Each tie-breaker only separates rows
 * still level on every earlier one, which is what head to head needs (it
 * is computed among the tied group only). Rows level on everything keep
 * their input order. Without `ctx`, head to head cannot separate anyone and
 * is skipped in effect.
 */
export function rankRows(rows: readonly StandingRow[], tieBreakers: readonly TieBreaker[], ctx?: RankContext): StandingRow[] {
	const [first, ...rest] = tieBreakers;
	if (rows.length <= 1 || !first) return [...rows];

	let groups: StandingRow[][];
	if (first.kind === "name") {
		const sorted = [...rows].sort((x, y) => x.team.name.localeCompare(y.team.name));
		groups = partition(sorted, (x, y) => x.team.name.localeCompare(y.team.name) === 0);
	} else {
		const keys = numericKeys(first, rows, ctx);
		const key = (r: StandingRow): number => keys.get(r) ?? 0;
		const sorted = [...rows].sort((x, y) => key(y) - key(x));
		groups = partition(sorted, (x, y) => key(x) === key(y));
	}
	return groups.flatMap((g) => rankRows(g, rest, ctx));
}

function partition<T>(sorted: readonly T[], same: (x: T, y: T) => boolean): T[][] {
	const groups: T[][] = [];
	for (const item of sorted) {
		const last = groups[groups.length - 1];
		const head = last?.[0];
		if (last && head !== undefined && same(head, item)) last.push(item);
		else groups.push([item]);
	}
	return groups;
}
