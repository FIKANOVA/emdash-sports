// MS-7 parity: a recorded set of fictional, Nondies-shaped rugby fixtures
// run through BOTH today's packages/sports functions and the new core must
// give identical tables, seeds and pairings. The old code is imported by
// relative path here only; packages/core itself never depends on it.

import { describe, expect, it } from "vitest";
import {
	computeStandingsWithScheme,
	pairBracket as oldPairBracket,
	seedKnockoutFromPools as oldSeed,
	type StandingRow as OldRow,
	type StandingsMatch,
	type StandingsOverride as OldOverride,
} from "../../sports/src/standings";
import { RUGBY_SEVENS_TOURNAMENT as OLD_SEVENS, RUGBY_UNION_15S_LEAGUE as OLD_15S } from "../../sports/src/scoring";
import {
	computeTable,
	pairBracket,
	rugbySevens,
	rugbyUnion15s,
	seedKnockoutFromPools,
	type Match,
	type SportPack,
	type StandingRow,
	type StandingsOverride,
} from "../src/index";

const club = (id: string, name: string) => ({ id, name, slug: id, logo: null });
const RIV = club("riverside", "Riverside RFC");
const HIL = club("hillcrest", "Hillcrest Hawks");
const LAK = club("lakeside", "Lakeside Lions");
const NOR = club("northgate", "Northgate Nomads");
const ASH = club("ashford", "Ashford Vale");
const KIN = club("kingsbridge", "Kingsbridge Rovers");

type Side = { team: ReturnType<typeof club> | null; score: number | null; tries?: number };
let n = 0;
const fx = (home: Side, away: Side, status: StandingsMatch["status"] = "ft", group: string | null = null): StandingsMatch => ({
	id: `fx${++n}`,
	competition: "Fictional Cup",
	season: "2026",
	group,
	status,
	home,
	away,
});

// A league season shaped like the Nondies fixtures_results data: scores with
// try counts (sometimes missing), draws, narrow losses, upcoming and
// cancelled rows, and a row with an unknown opponent.
const league: StandingsMatch[] = [
	fx({ team: RIV, score: 32, tries: 5 }, { team: HIL, score: 27, tries: 4 }),
	fx({ team: LAK, score: 18, tries: 2 }, { team: NOR, score: 18, tries: 2 }),
	fx({ team: ASH, score: 10, tries: 1 }, { team: KIN, score: 41, tries: 6 }),
	fx({ team: HIL, score: 22 }, { team: LAK, score: 15 }),
	fx({ team: NOR, score: 3, tries: 0 }, { team: RIV, score: 9, tries: 0 }),
	fx({ team: KIN, score: 24, tries: 4 }, { team: HIL, score: 17, tries: 2 }),
	fx({ team: ASH, score: 28, tries: 4 }, { team: LAK, score: 30, tries: 4 }),
	fx({ team: RIV, score: 13 }, { team: KIN, score: 13 }),
	fx({ team: NOR, score: 0, tries: 0 }, { team: ASH, score: 7, tries: 1 }),
	fx({ team: LAK, score: 26, tries: 4 }, { team: RIV, score: 20, tries: 3 }),
	fx({ team: HIL, score: 15, tries: 3 }, { team: ASH, score: 12, tries: 2 }),
	fx({ team: KIN, score: 36, tries: 5 }, { team: NOR, score: 5, tries: 1 }),
	fx({ team: RIV, score: null }, { team: ASH, score: null }, "upcoming"),
	fx({ team: HIL, score: 10 }, { team: NOR, score: 0 }, "cancelled"),
	fx({ team: LAK, score: 5 }, { team: KIN, score: 0 }, "live"),
	fx({ team: null, score: 50 }, { team: RIV, score: 0 }),
];

// Map an old-shape fixture to the core Match: the score is entered
// directly and try totals become recorded counts.
function toCore(m: StandingsMatch): Match {
	const tries = (t?: number) => (t === undefined ? null : { try: t });
	return {
		id: m.id,
		competition: m.competition,
		season: m.season ?? null,
		group: m.group ?? null,
		status: m.status,
		home: m.home.team,
		away: m.away.team,
		score: m.home.score == null || m.away.score == null ? null : { home: m.home.score, away: m.away.score },
		counts: { home: tries(m.home.tries), away: tries(m.away.tries) },
	};
}

// Old rows have no `counts`; compare every field the old engine produces.
const strip = (rows: StandingRow[]): OldRow[] => rows.map(({ counts: _counts, ...rest }) => rest);

function both(pack: SportPack, oldScheme: typeof OLD_15S, matches: StandingsMatch[], overrides: OldOverride[] = []) {
	const before = computeStandingsWithScheme(matches, oldScheme, overrides);
	const after = computeTable(pack, matches.map(toCore), { overrides: overrides as StandingsOverride[] });
	return { before, after: strip(after), afterFull: after };
}

describe("MS-7: rugby union 15s reproduces today's emdash-sports tables", () => {
	it("league season gives an identical table", () => {
		const { before, after } = both(rugbyUnion15s, OLD_15S, league);
		expect(before.length).toBe(6);
		expect(after).toEqual(before);
		// Sanity: the fixture set exercises both bonus types.
		expect(before.some((r) => r.bonus > 0)).toBe(true);
	});

	it("league season with manual override rows gives an identical table", () => {
		const overrides: OldOverride[] = [
			{ teamId: "lakeside", competition: "Fictional Cup", row: { played: 6, won: 5, drawn: 1, lost: 0, pointsFor: 140, pointsAgainst: 60, pointsDiff: 80, bonus: 4, points: 26 } },
			{ teamId: "westbury", competition: "Fictional Cup", row: { played: 1, won: 0, drawn: 0, lost: 1, pointsFor: 0, pointsAgainst: 10, pointsDiff: -10, bonus: 0, points: 0 } },
		];
		const { before, after } = both(rugbyUnion15s, OLD_15S, league, overrides);
		expect(after).toEqual(before);
	});

	it("ties resolved by points difference, points for and name give the same order", () => {
		const ties: StandingsMatch[] = [
			fx({ team: RIV, score: 20 }, { team: HIL, score: 10 }),
			fx({ team: LAK, score: 30 }, { team: NOR, score: 20 }),
			fx({ team: ASH, score: 15 }, { team: KIN, score: 15 }),
			fx({ team: NOR, score: 15 }, { team: KIN, score: 15 }),
		];
		const { before, after } = both(rugbyUnion15s, OLD_15S, ties);
		expect(after).toEqual(before);
	});

	it("rugby sevens tournament pools, seeding and pairing are identical", () => {
		const poolA = [
			fx({ team: RIV, score: 24 }, { team: HIL, score: 7 }, "ft", "A"),
			fx({ team: LAK, score: 12 }, { team: RIV, score: 19 }, "ft", "A"),
			fx({ team: HIL, score: 14 }, { team: LAK, score: 14 }, "ft", "A"),
		];
		const poolB = [
			fx({ team: NOR, score: 21 }, { team: ASH, score: 0 }, "ft", "B"),
			fx({ team: KIN, score: 5 }, { team: NOR, score: 26 }, "ft", "B"),
			fx({ team: ASH, score: 17 }, { team: KIN, score: 12 }, "ft", "B"),
		];
		const a = both(rugbySevens, OLD_SEVENS, poolA);
		const b = both(rugbySevens, OLD_SEVENS, poolB);
		expect(a.after).toEqual(a.before);
		expect(b.after).toEqual(b.before);

		const oldSeeds = oldSeed([
			{ poolId: "A", rows: a.before },
			{ poolId: "B", rows: b.before },
		]);
		const newSeeds = seedKnockoutFromPools([
			{ poolId: "A", rows: a.afterFull },
			{ poolId: "B", rows: b.afterFull },
		]);
		expect(newSeeds).toEqual(oldSeeds);
		const ids = (pairs: Array<[{ team: { id: string } }, { team: { id: string } }]>) => pairs.map(([x, y]) => [x.team.id, y.team.id]);
		expect(ids(pairBracket(newSeeds))).toEqual(ids(oldPairBracket(oldSeeds)));
	});
});
