// seeding.ts: pools-to-knockout seeding. Ported from
// packages/sports/src/standings.ts (seedKnockoutFromPools, pairBracket).

import type { StandingRow, TeamRef } from "./model";
import type { TieBreaker } from "./pack";
import { rankRows } from "./table";

export interface PoolResult {
	poolId: string;
	/** The pool's table, already ranked (e.g. from computeTable). */
	rows: readonly StandingRow[];
}

export interface KnockoutSeed {
	/** 1 = top overall seed. */
	rank: number;
	team: TeamRef;
	poolId: string;
	/** 1-based position within the team's own pool. */
	poolPosition: number;
}

/** Cross-pool order used when none is given: points, then difference, then scored. */
export const DEFAULT_SEEDING_TIE_BREAKERS: readonly TieBreaker[] = [
	{ kind: "points" },
	{ kind: "difference" },
	{ kind: "scored" },
];

/**
 * Seed a knockout from pool tables: every pool winner first, then every
 * runner-up, and so on. Within each finishing position, teams are ranked
 * by `tieBreakers` (head to head does not apply across pools and is
 * ignored). Teams level on everything keep the order of `pools`.
 */
export function seedKnockoutFromPools(
	pools: readonly PoolResult[],
	tieBreakers: readonly TieBreaker[] = DEFAULT_SEEDING_TIE_BREAKERS,
): KnockoutSeed[] {
	const crossPool = tieBreakers.filter((t) => t.kind !== "headToHead");
	const byPosition: { row: StandingRow; poolId: string }[][] = [];
	for (const pool of pools) {
		pool.rows.forEach((row, i) => {
			(byPosition[i] ??= []).push({ row, poolId: pool.poolId });
		});
	}

	const seeds: KnockoutSeed[] = [];
	let rank = 1;
	byPosition.forEach((group, index) => {
		const poolOf = new Map(group.map((g) => [g.row, g.poolId]));
		const ranked = rankRows(
			group.map((g) => g.row),
			crossPool,
		);
		for (const row of ranked) {
			seeds.push({ rank: rank++, team: row.team, poolId: poolOf.get(row) ?? "unknown", poolPosition: index + 1 });
		}
	});
	return seeds;
}

/**
 * Standard bracket pairing: first v last, second v second-last, and so on
 * (1v8, 2v7, 3v6, 4v5 for eight seeds). With an odd count the middle seed
 * is left unpaired (a bye); the caller decides what to do with it.
 */
export function pairBracket<T>(seeds: readonly T[]): Array<[T, T]> {
	const pairs: Array<[T, T]> = [];
	for (let i = 0, j = seeds.length - 1; i < j; i++, j--) {
		const high = seeds[i];
		const low = seeds[j];
		if (high !== undefined && low !== undefined) pairs.push([high, low]);
	}
	return pairs;
}
