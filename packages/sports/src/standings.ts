// LEGACY (0.1.x), FROZEN. The plugin no longer imports this file: scoring
// and tables now come from @matchsheet/core. It stays only as the "before"
// side of core's MS-7 parity test (packages/core/tests/parity.test.ts),
// which imports it by relative path. It is not bundled (nothing in
// src/plugin.ts reaches it) and is excluded from this package's typecheck,
// as core checks it with tsconfig.parity.json. Remove it once the parity
// test keeps its own copy.
// standings.ts — the standings engine (BUILD_PLAN.md M3 items 2-4).
//
// Deliberately reuses the shape already proven in the site's own
// src/lib/matches.ts (Match, StandingRow, TeamRef) rather than inventing a
// parallel model -- the plugin computes the SAME table shape the site
// already renders via StandingsTable.astro, just triggered by a hook
// instead of computed inline on every page request. Site-specific
// resolution (club/squad aliasing, seed-key fallbacks) stays in the site's
// src/lib/refs.ts and src/lib/matches.ts; this module only needs already-
// normalised Match[] input, so it has zero club-specific code.

import { computeBonusPoints, resultPoints, type PointsScheme } from "./scoring";

export interface TeamRef {
	id: string;
	name: string;
	slug?: string | null;
	logo?: string | null;
}

export interface StandingsMatchSide {
	team: TeamRef | null;
	score: number | null;
	/** Tries scored, when known -- needed for the 4-try bonus. Omit/0 if unknown. */
	tries?: number;
}

export interface StandingsMatch {
	id: string;
	competition: string;
	season?: string | null;
	group?: string | null;
	status: "upcoming" | "live" | "ft" | "cancelled";
	home: StandingsMatchSide;
	away: StandingsMatchSide;
}

export interface StandingRow {
	team: TeamRef;
	played: number;
	won: number;
	drawn: number;
	lost: number;
	pointsFor: number;
	pointsAgainst: number;
	pointsDiff: number;
	bonus: number;
	points: number;
	/** True when this row was set by an editor override rather than computed. */
	isOverride?: boolean;
}

export interface StandingsOverride {
	teamId: string;
	competition: string;
	season?: string | null;
	group?: string | null;
	/** Full replacement row -- editor-corrected rows always win over computed ones. */
	row: Omit<StandingRow, "team" | "isOverride">;
}

/**
 * Compute a table for one competition/season/group slice from completed
 * matches, using a configurable points scheme (BUILD_PLAN.md M3 item 2).
 * Manual overrides (editor-corrected rows) replace the computed row for
 * that team entirely and are never recomputed away by a later sync --
 * callers apply `overrides` after calling this function.
 */
export function computeStandingsWithScheme(
	matches: StandingsMatch[],
	scheme: PointsScheme,
	overrides: StandingsOverride[] = [],
): StandingRow[] {
	const table = new Map<string, StandingRow>();
	const ensure = (t: TeamRef | null): StandingRow | null => {
		if (!t) return null;
		if (!table.has(t.id)) {
			table.set(t.id, {
				team: t,
				played: 0,
				won: 0,
				drawn: 0,
				lost: 0,
				pointsFor: 0,
				pointsAgainst: 0,
				pointsDiff: 0,
				bonus: 0,
				points: 0,
			});
		}
		return table.get(t.id)!;
	};

	for (const m of matches) {
		if (m.status !== "ft" || m.home.score == null || m.away.score == null) continue;
		const h = ensure(m.home.team);
		const a = ensure(m.away.team);
		if (!h || !a) continue;

		h.played++;
		a.played++;
		h.pointsFor += m.home.score;
		h.pointsAgainst += m.away.score;
		a.pointsFor += m.away.score;
		a.pointsAgainst += m.home.score;

		const homeWon = m.home.score > m.away.score;
		const awayWon = m.away.score > m.home.score;
		const drawn = m.home.score === m.away.score;

		if (homeWon) {
			h.won++;
			a.lost++;
		} else if (awayWon) {
			a.won++;
			h.lost++;
		} else {
			h.drawn++;
			a.drawn++;
		}

		h.points += resultPoints(scheme, homeWon ? "win" : drawn ? "draw" : "loss");
		a.points += resultPoints(scheme, awayWon ? "win" : drawn ? "draw" : "loss");

		const homeBonus = computeBonusPoints(scheme, {
			triesScored: m.home.tries ?? 0,
			pointsFor: m.home.score,
			pointsAgainst: m.away.score,
			won: homeWon,
			drawn,
		});
		const awayBonus = computeBonusPoints(scheme, {
			triesScored: m.away.tries ?? 0,
			pointsFor: m.away.score,
			pointsAgainst: m.home.score,
			won: awayWon,
			drawn,
		});
		h.bonus += homeBonus;
		a.bonus += awayBonus;
		h.points += homeBonus;
		a.points += awayBonus;
	}

	const rows = [...table.values()];
	for (const r of rows) r.pointsDiff = r.pointsFor - r.pointsAgainst;

	// Apply manual overrides (BUILD_PLAN.md M3 item 2's "manual override
	// rows, always win"): replace the computed row's stats entirely, but
	// keep the team ref from the computed pass (or synthesise one if the
	// override references a team with no matches at all -- a common case
	// for "other clubs' results aren't in our CMS", SPEC.md §4.1).
	for (const o of overrides) {
		const existing = table.get(o.teamId);
		const team = existing?.team ?? { id: o.teamId, name: o.teamId };
		table.set(o.teamId, { team, ...o.row, isOverride: true });
	}

	const finalRows = [...table.values()];
	finalRows.sort(
		(x, y) =>
			y.points - x.points ||
			y.pointsDiff - x.pointsDiff ||
			y.pointsFor - x.pointsFor ||
			x.team.name.localeCompare(y.team.name),
	);
	return finalRows;
}

// -- Pool -> knockout seeding (BUILD_PLAN.md M3 item 4) ----------------

export interface PoolResult {
	poolId: string;
	rows: StandingRow[];
}

export interface KnockoutSeed {
	rank: number; // 1 = top overall seed
	team: TeamRef;
	poolId: string;
	poolPosition: number; // position within their own pool
}

/**
 * Seed a knockout bracket from multiple pool tables. Cross-pool ranking:
 * all pool winners first (ranked by points, then diff), then all
 * runners-up, then all thirds, etc. -- the standard "best Nth-place
 * across pools" tournament seeding pattern (SVNS/sevens format).
 */
export function seedKnockoutFromPools(pools: PoolResult[]): KnockoutSeed[] {
	const byPosition: StandingRow[][] = [];
	for (const pool of pools) {
		pool.rows.forEach((row, i) => {
			byPosition[i] ??= [];
			byPosition[i].push(row);
		});
	}

	const seeds: KnockoutSeed[] = [];
	let rank = 1;
	for (const positionGroup of byPosition) {
		const sorted = [...positionGroup].sort(
			(x, y) => y.points - x.points || y.pointsDiff - x.pointsDiff || y.pointsFor - x.pointsFor,
		);
		for (const row of sorted) {
			const poolIndex = pools.findIndex((p) => p.rows.includes(row));
			seeds.push({
				rank: rank++,
				team: row.team,
				poolId: pools[poolIndex]?.poolId ?? "unknown",
				poolPosition: byPosition.indexOf(positionGroup) + 1,
			});
		}
	}
	return seeds;
}

/** Standard bracket pairing for a power-of-two seed count (1v8, 2v7, ... for 8 seeds). */
export function pairBracket(seeds: KnockoutSeed[]): Array<[KnockoutSeed, KnockoutSeed]> {
	const n = seeds.length;
	const pairs: Array<[KnockoutSeed, KnockoutSeed]> = [];
	for (let i = 0; i < n / 2; i++) {
		pairs.push([seeds[i], seeds[n - 1 - i]]);
	}
	return pairs;
}
