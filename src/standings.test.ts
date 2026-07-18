import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStandingsWithScheme, pairBracket, seedKnockoutFromPools, type StandingsMatch } from "./standings";
import { RUGBY_SEVENS_TOURNAMENT, RUGBY_UNION_15S_LEAGUE } from "./scoring";

const team = (id: string) => ({ id, name: id });

test("computeStandingsWithScheme: basic win/draw/loss table under 15s league", () => {
	const matches: StandingsMatch[] = [
		{
			id: "m1",
			competition: "Kenya Cup",
			season: "2026",
			group: null,
			status: "ft",
			home: { team: team("a"), score: 20, tries: 3 },
			away: { team: team("b"), score: 10, tries: 1 },
		},
		{
			id: "m2",
			competition: "Kenya Cup",
			season: "2026",
			group: null,
			status: "ft",
			home: { team: team("b"), score: 15, tries: 2 },
			away: { team: team("a"), score: 15, tries: 2 },
		},
	];
	const rows = computeStandingsWithScheme(matches, RUGBY_UNION_15S_LEAGUE);
	const a = rows.find((r) => r.team.id === "a")!;
	const b = rows.find((r) => r.team.id === "b")!;

	assert.equal(a.played, 2);
	assert.equal(a.won, 1);
	assert.equal(a.drawn, 1);
	assert.equal(a.lost, 0);
	assert.equal(a.points, 4 + 2); // win + draw, no bonus (< 4 tries either match)

	assert.equal(b.played, 2);
	assert.equal(b.won, 0);
	assert.equal(b.drawn, 1);
	assert.equal(b.lost, 1);
});

test("computeStandingsWithScheme: upcoming/live matches are excluded from the table", () => {
	const matches: StandingsMatch[] = [
		{
			id: "m1",
			competition: "Kenya Cup",
			season: "2026",
			group: null,
			status: "upcoming",
			home: { team: team("a"), score: null },
			away: { team: team("b"), score: null },
		},
	];
	const rows = computeStandingsWithScheme(matches, RUGBY_UNION_15S_LEAGUE);
	assert.equal(rows.length, 0);
});

test("computeStandingsWithScheme: manual override always wins over the computed row", () => {
	const matches: StandingsMatch[] = [
		{
			id: "m1",
			competition: "Kenya Cup",
			season: "2026",
			group: null,
			status: "ft",
			home: { team: team("a"), score: 20 },
			away: { team: team("b"), score: 10 },
		},
	];
	const rows = computeStandingsWithScheme(matches, RUGBY_UNION_15S_LEAGUE, [
		{
			teamId: "a",
			competition: "Kenya Cup",
			row: { played: 10, won: 9, drawn: 0, lost: 1, pointsFor: 300, pointsAgainst: 100, pointsDiff: 200, bonus: 3, points: 39 },
		},
	]);
	const a = rows.find((r) => r.team.id === "a")!;
	assert.equal(a.isOverride, true);
	assert.equal(a.played, 10);
	assert.equal(a.points, 39);
});

test("computeStandingsWithScheme: sorts by points, then diff, then points-for", () => {
	const matches: StandingsMatch[] = [
		{
			id: "m1",
			competition: "X",
			season: null,
			group: null,
			status: "ft",
			home: { team: team("a"), score: 30 },
			away: { team: team("b"), score: 0 },
		},
		{
			id: "m2",
			competition: "X",
			season: null,
			group: null,
			status: "ft",
			home: { team: team("c"), score: 20 },
			away: { team: team("d"), score: 5 },
		},
	];
	const rows = computeStandingsWithScheme(matches, RUGBY_SEVENS_TOURNAMENT);
	// a and c both won (3 pts each); a has the bigger points-diff (+30 vs +15)
	assert.equal(rows[0].team.id, "a");
	assert.equal(rows[1].team.id, "c");
});

test("seedKnockoutFromPools + pairBracket: seeds pool winners before runners-up, pairs 1v4/2v3", () => {
	const poolA = {
		poolId: "A",
		rows: [
			{ team: team("a1"), played: 3, won: 3, drawn: 0, lost: 0, pointsFor: 60, pointsAgainst: 10, pointsDiff: 50, bonus: 0, points: 9 },
			{ team: team("a2"), played: 3, won: 1, drawn: 0, lost: 2, pointsFor: 30, pointsAgainst: 40, pointsDiff: -10, bonus: 0, points: 3 },
		],
	};
	const poolB = {
		poolId: "B",
		rows: [
			{ team: team("b1"), played: 3, won: 2, drawn: 0, lost: 1, pointsFor: 50, pointsAgainst: 20, pointsDiff: 30, bonus: 0, points: 6 },
			{ team: team("b2"), played: 3, won: 0, drawn: 0, lost: 3, pointsFor: 10, pointsAgainst: 60, pointsDiff: -50, bonus: 0, points: 0 },
		],
	};
	const seeds = seedKnockoutFromPools([poolA, poolB]);
	// Winners (rank 1-2) come before runners-up (rank 3-4); within each group,
	// sorted by points then diff then points-for. Winners: a1 (9pts) > b1
	// (6pts). Runners-up: a2 (3pts) > b2 (0pts) -- so the full seed order is
	// a1, b1, a2, b2, NOT grouped by pool.
	assert.deepEqual(seeds.map((s) => s.team.id), ["a1", "b1", "a2", "b2"]);

	const pairs = pairBracket(seeds);
	assert.equal(pairs.length, 2);
	// Standard power-of-two pairing on the seed list above: 1v4, 2v3.
	assert.deepEqual([pairs[0][0].team.id, pairs[0][1].team.id], ["a1", "b2"]); // 1 v 4
	assert.deepEqual([pairs[1][0].team.id, pairs[1][1].team.id], ["b1", "a2"]); // 2 v 3
});
