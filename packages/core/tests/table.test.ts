import { describe, expect, it } from "vitest";
import {
	RUGBY_SEVENS_TOURNAMENT,
	computeTable,
	football,
	headToHeadPoints,
	inSlice,
	rankRows,
	rugbySevens,
	rugbyUnion15s,
	summariseMatch,
	type Match,
	type StandingRow,
} from "../src/index";
import { match, team, times } from "./helpers";

const ids = (rows: StandingRow[]) => rows.map((r) => r.team.id);
const row = (rows: StandingRow[], id: string) => {
	const r = rows.find((x) => x.team.id === id);
	if (!r) throw new Error(`no row ${id}`);
	return r;
};

const A = team("a", "Ashford Vale");
const B = team("b", "Brookfield");
const C = team("c", "Castlemoor");
const D = team("d", "Dunmere");

describe("computeTable basics", () => {
	it("counts only full-time matches with both teams and a result", () => {
		const rows = computeTable(rugbyUnion15s, [
			match(A, B, { status: "upcoming" }),
			match(A, B, { status: "live", score: { home: 5, away: 0 } }),
			match(A, B, { status: "cancelled", score: { home: 5, away: 0 } }),
			match(A, null, { score: { home: 5, away: 0 } }),
			match(A, B),
		]);
		expect(rows).toEqual([]);
	});

	it("builds rugby 15s rows with bonus points included in points", () => {
		const rows = computeTable(rugbyUnion15s, [
			// A 4 tries + 4 conversions = 28; B 3 tries + 3 conversions + 1 penalty = 24 (loses by 4).
			match(A, B, { events: [...times(4, "try", "home"), ...times(4, "conversion", "home"), ...times(3, "try", "away"), ...times(3, "conversion", "away"), { type: "penalty", team: "away" }] }),
			match(B, A, { score: { home: 15, away: 15 } }),
		]);
		expect(row(rows, "a")).toEqual({
			team: A, played: 2, won: 1, drawn: 1, lost: 0, pointsFor: 43, pointsAgainst: 39, pointsDiff: 4, bonus: 1, points: 4 + 1 + 2, counts: { try: 4, conversion: 4 },
		});
		expect(row(rows, "b")).toMatchObject({ played: 2, won: 0, drawn: 1, lost: 1, bonus: 1, points: 1 + 2, counts: { try: 3, conversion: 3, penalty: 1 } });
		expect(ids(rows)).toEqual(["a", "b"]);
	});

	it("accepts a scheme id or object", () => {
		const ms = [match(A, B, { score: { home: 10, away: 12 } })];
		expect(row(computeTable(rugbySevens, ms, { scheme: "rugby-sevens-tournament" }), "a").points).toBe(1);
		expect(row(computeTable(rugbyUnion15s, ms, { scheme: RUGBY_SEVENS_TOURNAMENT }), "a").points).toBe(1);
		expect(row(computeTable(rugbyUnion15s, ms), "a").points).toBe(1); // losing bonus
	});
});

describe("tie-breakers", () => {
	it("points", () => {
		const rows = computeTable(football, [match(A, B, { score: { home: 0, away: 1 } })]);
		expect(ids(rows)).toEqual(["b", "a"]);
	});

	it("difference, then scored (sevens)", () => {
		const zed = { ...A, name: "Zed" }; // so "scored" must beat the name order
		const rows = computeTable(rugbySevens, [
			match(zed, C, { score: { home: 30, away: 10 } }),
			match(B, D, { score: { home: 20, away: 0 } }),
			match(D, C, { score: { home: 0, away: 1 } }), // keeps C and D apart from the first two on points
		]);
		// A and B: 3 points, PD +20; A scored more. C: 3+1=4 points. D: 1+1=2.
		expect(ids(rows)).toEqual(["c", "a", "b", "d"]);
		expect(ids(computeTable(rugbySevens, [match(A, B, { score: { home: 7, away: 0 } }), match(C, D, { score: { home: 14, away: 0 } })]))).toEqual(["c", "a", "b", "d"]);
	});

	it("wins", () => {
		const ms: Match[] = [
			match(A, B, { score: { home: 1, away: 0 } }),
			match(C, A, { score: { home: 1, away: 0 } }),
			match(B, D, { score: { home: 0, away: 0 } }),
			match(D, C, { score: { home: 2, away: 2 } }),
			match(D, A, { score: { home: 0, away: 0 } }),
		];
		// A: W L D = 4 points (1 win). D: D D D = 3. Give D a fourth draw to tie with A on points but fewer wins.
		ms.push(match(D, B, { score: { home: 1, away: 1 } }));
		const rows = computeTable(football, ms, { tieBreakers: [{ kind: "points" }, { kind: "wins" }] });
		expect(row(rows, "a").points).toBe(4);
		expect(row(rows, "d").points).toBe(4);
		expect(ids(rows).indexOf("a")).toBeLessThan(ids(rows).indexOf("d"));
		const byName = computeTable(football, ms, { tieBreakers: [{ kind: "points" }, { kind: "name" }] });
		expect(ids(byName).indexOf("a")).toBeLessThan(ids(byName).indexOf("d"));
		const reversed = computeTable(football, ms.map((m) => ({ ...m, home: m.home?.id === "a" ? { ...A, name: "Zed" } : m.home, away: m.away?.id === "a" ? { ...A, name: "Zed" } : m.away })), {
			tieBreakers: [{ kind: "points" }, { kind: "wins" }, { kind: "name" }],
		});
		expect(ids(reversed).indexOf("a")).toBeLessThan(ids(reversed).indexOf("d"));
	});

	it("eventCount (tries)", () => {
		const ms = [
			match(A, C, { events: [...times(3, "try", "home")] }), // 15-0, 3 tries, no bonus
			match(B, D, { events: [...times(5, "penalty", "home")] }), // 15-0, 0 tries
		];
		const named = ms.map((m) => ({ ...m, home: m.home?.id === "a" ? { ...A, name: "Zed" } : m.home }));
		expect(ids(computeTable(rugbyUnion15s, named))).toEqual(["b", "a", "c", "d"]);
		const rows = computeTable(rugbyUnion15s, named, { tieBreakers: [{ kind: "points" }, { kind: "eventCount", eventType: "try" }, { kind: "name" }] });
		expect(ids(rows)).toEqual(["a", "b", "c", "d"]);
	});

	it("headToHead uses only matches between the tied teams", () => {
		const ms = [
			match(A, B, { score: { home: 1, away: 0 } }),
			match(C, A, { score: { home: 5, away: 0 } }),
			match(B, D, { score: { home: 6, away: 0 } }),
			match(D, C, { score: { home: 0, away: 0 } }),
		];
		// A and B both 3 points; B has the better goal difference, A won the meeting.
		expect(ids(computeTable(football, ms)).slice(0, 3)).toEqual(["c", "b", "a"]);
		const rows = computeTable(football, ms, { tieBreakers: [{ kind: "points" }, { kind: "headToHead" }, { kind: "difference" }] });
		expect(ids(rows).slice(0, 3)).toEqual(["c", "a", "b"]);

		const summaries = ms.map((m) => summariseMatch(football, m)).filter((s) => s !== null);
		const h2h = headToHeadPoints(new Set(["a", "b"]), { scheme: football.pointsSchemes[0]!, summaries });
		expect(Object.fromEntries(h2h)).toEqual({ a: 3, b: 0 });
	});

	it("headToHead without context cannot separate rows", () => {
		const rows = computeTable(football, [match(A, B, { score: { home: 1, away: 1 } })]);
		const reversed = [...rows].reverse();
		expect(rankRows(reversed, [{ kind: "headToHead" }])).toEqual(reversed);
	});

	it("name is A to Z, and rows level on everything keep input order", () => {
		const rows = computeTable(football, [match(D, C, { score: { home: 0, away: 0 } }), match(B, A, { score: { home: 0, away: 0 } })]);
		expect(ids(rows)).toEqual(["a", "b", "c", "d"]);
		const twin1 = team("t1", "Same Name");
		const twin2 = team("t2", "Same Name");
		expect(ids(computeTable(football, [match(twin2, twin1, { score: { home: 0, away: 0 } })]))).toEqual(["t2", "t1"]);
	});
});

describe("overrides", () => {
	const base = [match(A, B, { score: { home: 20, away: 10 } })];

	it("replace the computed row and rank with the rest", () => {
		const rows = computeTable(rugbyUnion15s, base, {
			overrides: [
				{ teamId: "b", competition: "Fictional League", row: { played: 10, won: 9, drawn: 0, lost: 1, pointsFor: 300, pointsAgainst: 100, pointsDiff: 200, bonus: 3, points: 39 } },
			],
		});
		expect(ids(rows)).toEqual(["b", "a"]);
		expect(row(rows, "b")).toEqual({ team: B, played: 10, won: 9, drawn: 0, lost: 1, pointsFor: 300, pointsAgainst: 100, pointsDiff: 200, bonus: 3, points: 39, counts: {}, isOverride: true });
		expect(row(rows, "a").isOverride).toBeUndefined();
	});

	it("add teams with no matches, named by teamName or id", () => {
		const zero = { played: 1, won: 0, drawn: 0, lost: 1, pointsFor: 0, pointsAgainst: 50, pointsDiff: -50, bonus: 0, points: 0 };
		const rows = computeTable(rugbyUnion15s, base, {
			overrides: [
				{ teamId: "x", teamName: "Exmoor", competition: "Fictional League", row: { ...zero, counts: { try: 2 } } },
				{ teamId: "y", competition: "Fictional League", row: zero },
			],
		});
		expect(row(rows, "x").team).toEqual({ id: "x", name: "Exmoor" });
		expect(row(rows, "x").counts).toEqual({ try: 2 });
		expect(row(rows, "y").team).toEqual({ id: "y", name: "y" });
	});
});

describe("inSlice", () => {
	it("matches competition, season and group, treating undefined as any", () => {
		const m = { competition: "Fictional League", season: "2026", group: null };
		expect(inSlice(m, {})).toBe(true);
		expect(inSlice(m, { competition: "Fictional League", season: "2026", group: null })).toBe(true);
		expect(inSlice(m, { competition: "Other" })).toBe(false);
		expect(inSlice(m, { season: "2025" })).toBe(false);
		expect(inSlice(m, { group: "A" })).toBe(false);
		expect(inSlice({ competition: "X" }, { season: null, group: null })).toBe(true);
	});
});

describe("direct final score with no events (MS-9)", () => {
	// A season recorded twice: once with full events, once as final scores only.
	const withEvents: Match[] = [
		// A 5 tries + 4 conversions = 33, B 0. A gets the try bonus.
		match(A, B, { events: [...times(5, "try", "home"), ...times(4, "conversion", "home")] }),
		// B 2 tries = 10, C 1 penalty = 3.
		match(B, C, { events: [...times(2, "try", "home"), { type: "penalty", team: "away" }] }),
		// C 1 try + 1 conversion = 7, A 1 penalty = 3. A loses by 4: losing bonus.
		match(C, A, { events: [{ type: "try", team: "home" }, { type: "conversion", team: "home" }, { type: "penalty", team: "away" }] }),
	];
	const scoresOnly: Match[] = withEvents.map((m) => {
		const s = summariseMatch(rugbyUnion15s, m);
		return { ...m, events: null, score: { home: s?.home.score ?? 0, away: s?.away.score ?? 0 } };
	});

	it("gives the same table positions", () => {
		expect(ids(computeTable(rugbyUnion15s, scoresOnly))).toEqual(ids(computeTable(rugbyUnion15s, withEvents)));
	});

	it("counts the try bonus as zero but keeps the score-based losing bonus", () => {
		const ev = row(computeTable(rugbyUnion15s, withEvents), "a");
		const sc = row(computeTable(rugbyUnion15s, scoresOnly), "a");
		expect(ev.bonus).toBe(2);
		expect(sc.bonus).toBe(1);
		expect({ ...sc, bonus: 0, points: 0, counts: {} }).toEqual({ ...ev, bonus: 0, points: 0, counts: {} });
	});

	it("football: score-only and events give identical rows apart from counts", () => {
		const fe = [match(A, B, { events: [{ type: "goal", team: "home" }, { type: "own_goal", team: "home" }] })];
		const fs = [match(A, B, { score: { home: 2, away: 0 } })];
		const strip = (rows: StandingRow[]) => rows.map((r) => ({ ...r, counts: {} }));
		expect(strip(computeTable(football, fs))).toEqual(strip(computeTable(football, fe)));
	});
});

describe("football table (MS-8)", () => {
	it("is 3/1/0 ranked by points, goal difference, then goals scored", () => {
		const ms = [
			match(A, B, { score: { home: 2, away: 0 } }),
			match(C, D, { score: { home: 3, away: 1 } }),
			match(A, C, { score: { home: 1, away: 1 } }),
			match(B, D, { score: { home: 0, away: 0 } }),
		];
		const rows = computeTable(football, ms);
		// A: W D = 4, GD +2, GF 3. C: W D = 4, GD +2, GF 4. B: L D = 1, GD -2. D: L D = 1, GD -2, GF 1.
		expect(ids(rows)).toEqual(["c", "a", "d", "b"]);
		expect(row(rows, "c")).toMatchObject({ played: 2, won: 1, drawn: 1, lost: 0, pointsFor: 4, pointsAgainst: 2, pointsDiff: 2, bonus: 0, points: 4 });
		expect(rows.every((r) => r.bonus === 0)).toBe(true);
	});
});
