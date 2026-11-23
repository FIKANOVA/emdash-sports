import { describe, expect, it } from "vitest";
import type { TableColumn } from "../src/pack";
import {
	BUILT_IN_PACKS,
	FOOTBALL_LEAGUE,
	RUGBY_LOSING_BONUS,
	RUGBY_SEVENS_TOURNAMENT,
	RUGBY_TRY_BONUS,
	RUGBY_UNION_15S_LEAGUE,
	bonusPoints,
	eventCountBonus,
	findScheme,
	football,
	getPack,
	losingMarginBonus,
	resolveScheme,
	resultPoints,
	rugbySevens,
	rugbyUnion15s,
	summariseMatch,
	validatePack,
	type Match,
	type SportPack,
} from "../src/index";
import { match, team } from "./helpers";

const A = team("riverside", "Riverside");
const B = team("hillcrest", "Hillcrest");

function summary(pack: SportPack, m: Match) {
	const s = summariseMatch(pack, m);
	if (!s) throw new Error("expected a result");
	return s;
}

describe("built-in packs", () => {
	it("are all valid and registered by id", () => {
		expect(Object.keys(BUILT_IN_PACKS).sort()).toEqual(["football", "rugby-sevens", "rugby-union-15s"]);
		for (const pack of Object.values(BUILT_IN_PACKS)) {
			expect(validatePack(pack)).toEqual([]);
			expect(getPack(pack.id)).toBe(pack);
		}
		expect(getPack("cricket")).toBeUndefined();
		expect(getPack("toString")).toBeUndefined();
	});

	it("define periods", () => {
		expect(rugbyUnion15s.periods).toEqual({ count: 2, minutes: 40, label: "Half" });
		expect(rugbySevens.periods).toEqual({ count: 2, minutes: 7, label: "Half" });
		expect(football.periods).toEqual({ count: 2, minutes: 45, label: "Half" });
	});

	it("keep the old scheme ids so stored settings resolve", () => {
		expect(findScheme("rugby-union-15s-league")).toEqual({ pack: rugbyUnion15s, scheme: RUGBY_UNION_15S_LEAGUE });
		expect(findScheme("rugby-sevens-tournament")).toEqual({ pack: rugbySevens, scheme: RUGBY_SEVENS_TOURNAMENT });
		expect(findScheme("football-league")?.pack).toBe(football);
		expect(findScheme("nope")).toBeUndefined();
	});

	it("resolveScheme picks by id, defaults, or throws", () => {
		expect(resolveScheme(rugbyUnion15s)).toBe(RUGBY_UNION_15S_LEAGUE);
		expect(resolveScheme(rugbySevens, "rugby-sevens-tournament")).toBe(RUGBY_SEVENS_TOURNAMENT);
		expect(resolveScheme(football, FOOTBALL_LEAGUE)).toBe(FOOTBALL_LEAGUE);
		expect(() => resolveScheme(football, "rugby-union-15s-league")).toThrow(/no points scheme/);
	});

	it("columns follow the spec", () => {
		expect(rugbyUnion15s.columns.map((c) => c.abbr)).toEqual(["P", "W", "D", "L", "PF", "PA", "PD", "B", "Pts"]);
		expect(football.columns.map((c) => c.abbr)).toEqual(["P", "W", "D", "L", "GF", "GA", "GD", "Pts"]);
	});
});

describe("points schemes", () => {
	it.each([
		[RUGBY_UNION_15S_LEAGUE, 4, 2, 0],
		[RUGBY_SEVENS_TOURNAMENT, 3, 2, 1],
		[FOOTBALL_LEAGUE, 3, 1, 0],
	])("%s awards win/draw/loss", (scheme, win, draw, loss) => {
		expect(resultPoints(scheme, "win")).toBe(win);
		expect(resultPoints(scheme, "draw")).toBe(draw);
		expect(resultPoints(scheme, "loss")).toBe(loss);
	});

	it("only the 15s league has bonus rules", () => {
		expect(RUGBY_UNION_15S_LEAGUE.bonusRules.map((r) => r.id)).toEqual(["try-bonus", "losing-bonus"]);
		expect(RUGBY_SEVENS_TOURNAMENT.bonusRules).toEqual([]);
		expect(FOOTBALL_LEAGUE.bonusRules).toEqual([]);
	});
});

describe("rugby 15s bonus rules", () => {
	const scheme = RUGBY_UNION_15S_LEAGUE;

	it("try bonus: 4 tries earns 1, 3 tries earns 0, win or lose", () => {
		const s = summary(rugbyUnion15s, match(A, B, { score: { home: 26, away: 28 }, counts: { home: { try: 4 }, away: { try: 3 } } }));
		expect(RUGBY_TRY_BONUS.award({ side: "home", own: s.home, opponent: s.away, outcome: "loss" })).toBe(1);
		expect(RUGBY_TRY_BONUS.award({ side: "away", own: s.away, opponent: s.home, outcome: "win" })).toBe(0);
	});

	it("losing bonus: lose by 7 earns 1, by 8 earns 0, winners and draws earn 0", () => {
		const by7 = summary(rugbyUnion15s, match(A, B, { score: { home: 10, away: 17 } }));
		expect(bonusPoints(scheme, by7, "home")).toBe(1);
		expect(bonusPoints(scheme, by7, "away")).toBe(0);
		const by8 = summary(rugbyUnion15s, match(A, B, { score: { home: 10, away: 18 } }));
		expect(bonusPoints(scheme, by8, "home")).toBe(0);
		const draw = summary(rugbyUnion15s, match(A, B, { score: { home: 10, away: 10 } }));
		expect(bonusPoints(scheme, draw, "home")).toBe(0);
		expect(RUGBY_LOSING_BONUS.needsEvents).toBe(false);
	});

	it("both bonuses stack for a narrow loser with 4 tries", () => {
		const s = summary(rugbyUnion15s, match(A, B, { score: { home: 24, away: 27 }, counts: { home: { try: 4 } } }));
		expect(bonusPoints(scheme, s, "home")).toBe(2);
	});

	it("event-dependent bonuses count as zero with a direct score and no recorded events (MS-9)", () => {
		const s = summary(rugbyUnion15s, match(A, B, { score: { home: 40, away: 0 } }));
		expect(bonusPoints(scheme, s, "home")).toBe(0);
	});

	it("needsEvents rules are skipped without event data even if they would award", () => {
		const always = { id: "always", label: "Always", needsEvents: true, award: () => 1 };
		const s = summary(rugbyUnion15s, match(A, B, { score: { home: 3, away: 0 } }));
		expect(bonusPoints({ ...scheme, bonusRules: [always] }, s, "home")).toBe(0);
	});
});

describe("bonus builders", () => {
	it("eventCountBonus and losingMarginBonus are configurable", () => {
		const threeGoals = eventCountBonus({ id: "g3", label: "3 goals", eventType: "goal", threshold: 3, points: 2 });
		const narrow = losingMarginBonus({ id: "n1", label: "Lose by 1", margin: 1, points: 1 });
		const s = summary(football, match(A, B, { events: [{ type: "goal", team: "home" }, { type: "goal", team: "home" }, { type: "goal", team: "home" }, ...Array.from({ length: 4 }, () => ({ type: "goal", team: "away" as const }))] }));
		const custom = { ...FOOTBALL_LEAGUE, bonusRules: [threeGoals, narrow] };
		expect(bonusPoints(custom, s, "home")).toBe(3);
		expect(bonusPoints(custom, s, "away")).toBe(2);
	});
});

describe("football has no rugby concepts (MS-8)", () => {
	it("has no tries, no bonus rules and no bonus column", () => {
		// The contract's empty `bonusRules` key is checked separately below, so drop it from the text scan.
		const text = JSON.stringify(football, (k, v: unknown) => (k === "bonusRules" ? undefined : v)).toLowerCase();
		expect(text).not.toMatch(/try|tries|bonus|conversion/);
		expect(football.pointsSchemes.every((s) => s.bonusRules.length === 0)).toBe(true);
		expect(football.columns.some((c) => "field" in c && c.field === "bonus")).toBe(false);
	});
});

describe("validatePack", () => {
	it("reports structural problems", () => {
		const broken: SportPack = {
			...football,
			id: "Bad Id",
			label: " ",
			eventTypes: [
				{ id: "goal", label: "Goal", points: 1 },
				{ id: "goal", label: "Goal again", points: -1 },
			],
			periods: { count: 0, minutes: 0, label: "Half" },
			pointsSchemes: [FOOTBALL_LEAGUE, FOOTBALL_LEAGUE],
			defaultSchemeId: "missing",
			tieBreakers: [{ kind: "eventCount", eventType: "try" }],
			columns: [{ eventCount: "try", abbr: "T", label: "Tries" }],
		};
		const problems = validatePack(broken);
		expect(problems).toEqual(
			expect.arrayContaining([
				expect.stringMatching(/Pack id/),
				"Pack label is empty",
				'Duplicate event type id "goal"',
				expect.stringMatching(/"goal" points/),
				"Periods count must be at least 1",
				"Period length must be more than 0 minutes",
				'Duplicate points scheme id "football-league"',
				expect.stringMatching(/Default scheme "missing"/),
				'Tie-breaker counts unknown event type "try"',
				'Column "T" counts unknown event type "try"',
			]),
		);
		expect(validatePack({ ...football, eventTypes: [], pointsSchemes: [], tieBreakers: [], columns: [] })).toEqual(
			expect.arrayContaining(["Pack has no event types", "Pack has no points schemes", "Pack has no tie-breakers", "Pack has no table columns"]),
		);
	});
});

describe("table columns", () => {
	it("shows a bonus column for rugby 15s but not for sevens or football", async () => {
		const { rugbyUnion15s } = await import("../src/packs/rugby-union-15s");
		const { rugbySevens } = await import("../src/packs/rugby-sevens");
		const { football } = await import("../src/packs/football");
		const hasBonus = (cols: readonly TableColumn[]) => cols.some((c) => "field" in c && c.field === "bonus");
		expect(hasBonus(rugbyUnion15s.columns)).toBe(true);
		expect(hasBonus(rugbySevens.columns)).toBe(false);
		expect(hasBonus(football.columns)).toBe(false);
	});
});
