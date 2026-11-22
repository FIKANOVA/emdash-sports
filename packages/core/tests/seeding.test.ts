import { describe, expect, it } from "vitest";
import { computeTable, pairBracket, rugbySevens, seedKnockoutFromPools, type StandingRow } from "../src/index";
import { match, team } from "./helpers";

const r = (id: string, points: number, pointsDiff: number, pointsFor: number): StandingRow => ({
	team: team(id),
	played: 3,
	won: 0,
	drawn: 0,
	lost: 0,
	pointsFor,
	pointsAgainst: pointsFor - pointsDiff,
	pointsDiff,
	bonus: 0,
	points,
	counts: {},
});

describe("seedKnockoutFromPools", () => {
	it("seeds every pool winner before every runner-up", () => {
		const seeds = seedKnockoutFromPools([
			{ poolId: "A", rows: [r("a1", 9, 50, 60), r("a2", 3, -10, 30)] },
			{ poolId: "B", rows: [r("b1", 6, 30, 50), r("b2", 0, -50, 10)] },
		]);
		expect(seeds.map((s) => [s.rank, s.team.id, s.poolId, s.poolPosition])).toEqual([
			[1, "a1", "A", 1],
			[2, "b1", "B", 1],
			[3, "a2", "A", 2],
			[4, "b2", "B", 2],
		]);
	});

	it("separates same-position teams by points, then difference, then scored, else pool order", () => {
		const seeds = seedKnockoutFromPools([
			{ poolId: "A", rows: [r("a1", 9, 10, 40)] },
			{ poolId: "B", rows: [r("b1", 9, 20, 30)] },
			{ poolId: "C", rows: [r("c1", 9, 20, 35)] },
			{ poolId: "D", rows: [r("d1", 9, 10, 40)] },
		]);
		expect(seeds.map((s) => s.team.id)).toEqual(["c1", "b1", "a1", "d1"]);
	});

	it("handles pools of different sizes and custom tie-breakers (ignoring head to head)", () => {
		const seeds = seedKnockoutFromPools(
			[
				{ poolId: "A", rows: [r("a1", 6, 0, 0), r("a2", 3, 0, 0), r("a3", 0, 0, 0)] },
				{ poolId: "B", rows: [r("b1", 6, 0, 0), r("b2", 3, 0, 0)] },
			],
			[{ kind: "headToHead" }, { kind: "name" }],
		);
		expect(seeds.map((s) => s.team.id)).toEqual(["a1", "b1", "a2", "b2", "a3"]);
	});

	it("works on tables from computeTable", () => {
		const t = (id: string) => team(id, id.toUpperCase());
		const poolA = computeTable(rugbySevens, [match(t("a1"), t("a2"), { score: { home: 21, away: 0 } })]);
		const poolB = computeTable(rugbySevens, [match(t("b1"), t("b2"), { score: { home: 14, away: 7 } })]);
		const seeds = seedKnockoutFromPools([
			{ poolId: "A", rows: poolA },
			{ poolId: "B", rows: poolB },
		]);
		expect(seeds.map((s) => s.team.id)).toEqual(["a1", "b1", "b2", "a2"]);
	});
});

describe("pairBracket", () => {
	it("pairs 1v8, 2v7, 3v6, 4v5", () => {
		expect(pairBracket([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([
			[1, 8],
			[2, 7],
			[3, 6],
			[4, 5],
		]);
	});

	it("leaves the middle seed unpaired for an odd count, and handles tiny inputs", () => {
		expect(pairBracket([1, 2, 3])).toEqual([[1, 3]]);
		expect(pairBracket([1])).toEqual([]);
		expect(pairBracket([])).toEqual([]);
	});
});
