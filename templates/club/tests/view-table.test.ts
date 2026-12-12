// view/table.ts: standings rows, the note under a table, top scorers, a
// club's standing card.

import { describe, expect, it } from "vitest";

import { packFor } from "../src/lib/sport";
import type { Standings, StandingsResult, StandingsRow } from "../src/lib/standings";
import { ordinal, recordStats, standingOf, standingsView, tableNote, topScorersPanel } from "../src/lib/view/table";
import { parseZones } from "../src/lib/zones";
import { CLUBS, fixture } from "./fakes";

function row(slug: string, name: string, points: number, extra: Partial<StandingsRow> = {}): StandingsRow {
	return {
		team: { id: `id-${slug}`, name, slug, logo: null },
		played: 3,
		won: 2,
		drawn: 0,
		lost: 1,
		pointsFor: 60,
		pointsAgainst: 40,
		pointsDiff: 20,
		bonus: 1,
		points,
		counts: { try: 8 },
		...extra,
	};
}

const TABLE: Standings = {
	competition: "westmere-premiership",
	competitionName: "Westmere Premiership",
	season: "2026-27",
	pack: "rugby-union-15s",
	scheme: "standard",
	columns: [
		{ abbr: "P", label: "Played", field: "played" },
		{ abbr: "PF", label: "Points for", field: "pointsFor" },
		{ abbr: "PD", label: "Points difference", field: "pointsDiff" },
		{ abbr: "T", label: "Tries", eventCount: "try" },
		{ abbr: "Pts", label: "Table points", field: "points" },
	],
	rows: [row("kestrelmoor", "Kestrelmoor RFC", 9), row("brackenridge", "Brackenridge RFC", 5), row("saltmarsh", "Saltmarsh", 1, { pointsDiff: -20 })],
	computedAt: "2026-12-13T09:15:00.000Z",
	truncated: false,
};
const OK: StandingsResult = { ok: true, table: TABLE };
const ZONES = parseZones("1-2: Semi-finals; 3: Relegation play-off");

describe("standingsView", () => {
	it("gives each column its phone and points classes", () => {
		const view = standingsView(OK, { clubs: CLUBS });
		expect(view.columns.map((c) => [c.abbr, c.className])).toEqual([
			["P", undefined],
			["PF", "col-wide"],
			["PD", undefined],
			["T", "col-wide"],
			["Pts", "col-pts"],
		]);
		expect(view.showForm).toBe(false);
	});

	it("keeps played, difference and points in the compact table", () => {
		expect(standingsView(OK, { clubs: CLUBS, compact: true }).columns.map((c) => c.abbr)).toEqual(["P", "PD", "Pts"]);
	});

	it("marks our row, zones, clubs and cells", () => {
		const { rows } = standingsView(OK, { clubs: CLUBS, homeClub: "kestrelmoor", zones: ZONES });
		expect(rows.map((r) => [r.position, r.ours, r.zone?.label ?? null])).toEqual([
			[1, true, "Semi-finals"],
			[2, false, "Semi-finals"],
			[3, false, "Relegation play-off"],
		]);
		expect(rows[0]?.style).toBe("--zone-color:var(--zone-first)");
		expect(rows[0]?.cells.map((c) => c.value)).toEqual([3, 60, "+20", 8, 9]);
		expect(rows[2]?.cells[2]?.value).toBe(-20);
		expect(rows[2]?.club).toBeUndefined();
		expect(rows[2]?.teamName).toBe("Saltmarsh");
	});

	it("adds form from the fixtures it is given", () => {
		const fixtures = [
			fixture("a", { match_status: "ft", home_score: 20, away_score: 10 }),
			fixture("b", { match_status: "ft", home_score: 5, away_score: 10 }),
		];
		const view = standingsView(OK, { clubs: CLUBS, fixtures });
		expect(view.showForm).toBe(true);
		expect(view.rows[0]?.form).toEqual(["W", "L"]);
		expect(view.rows[1]?.form).toEqual(["L", "W"]);
		expect(standingsView(OK, { clubs: CLUBS, fixtures, compact: true }).showForm).toBe(false);
	});

	it("is empty when the table could not be read", () => {
		expect(standingsView({ ok: false, message: "No table" }, { clubs: CLUBS })).toEqual({ columns: [], showForm: false, rows: [] });
	});
});

describe("tableNote", () => {
	it("lists the column key and when the table was worked out", () => {
		const note = tableNote([OK]);
		expect(note?.key).toBe("P played, PF points for, PD points difference, T tries, Pts table points");
		expect(note?.corrected).toBe(false);
		expect(note?.computedAt).toBe("2026-12-13T09:15:00.000Z");
		expect(note?.updated).toBe("13 Dec 2026, 09:15");
	});

	it("says when the club corrected a row, in any pool", () => {
		const corrected: StandingsResult = { ok: true, table: { ...TABLE, rows: [row("x", "X", 1, { isOverride: true })] } };
		expect(tableNote([OK, corrected])?.corrected).toBe(true);
	});

	it("is null without a table", () => {
		expect(tableNote([{ ok: false, message: "No table" }])).toBeNull();
		expect(tableNote([])).toBeNull();
	});
});

describe("topScorersPanel", () => {
	const scored = (slug: string, events: Array<Record<string, unknown>>) => fixture(slug, { match_status: "ft", events });

	it("heads the panel 'Our' when every scorer is ours", () => {
		const panel = topScorersPanel(packFor("rugby-union-15s"), [scored("a", [{ type: "try", team: "home", playerName: "Joel Ambrose" }])], "kestrelmoor");
		expect(panel.heading).toBe("Our top try scorers");
		expect(panel.rows).toEqual([{ name: "Joel Ambrose", club: "kestrelmoor", count: 1 }]);
	});

	it("says 'Top' when scorers come from several clubs, and uses the sport's word", () => {
		const fixtures = [
			scored("a", [
				{ type: "goal", team: "home", playerName: "A. Player" },
				{ type: "goal", team: "away", playerName: "B. Player" },
			]),
		];
		expect(topScorersPanel(packFor("football"), fixtures, "kestrelmoor").heading).toBe("Top goal scorers");
	});
});

describe("standingOf", () => {
	it("finds a club by slug or id, with its zone", () => {
		expect(standingOf(OK, "brackenridge", ZONES)).toMatchObject({ position: 2, of: 3, zone: { label: "Semi-finals" } });
		expect(standingOf(OK, "id-saltmarsh", ZONES)?.position).toBe(3);
	});

	it("is null for a club not in the table, or no table", () => {
		expect(standingOf(OK, "millhaven", ZONES)).toBeNull();
		expect(standingOf({ ok: false, message: "x" }, "kestrelmoor", ZONES)).toBeNull();
	});
});

describe("ordinal and recordStats", () => {
	it("writes ordinals", () => {
		expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
			"1st",
			"2nd",
			"3rd",
			"4th",
			"11th",
			"12th",
			"13th",
			"21st",
			"22nd",
			"23rd",
			"101st",
			"111th",
		]);
	});

	it("labels a record, with a plus on a positive difference", () => {
		const stats = recordStats({ played: 3, won: 2, drawn: 0, lost: 1, pointsDiff: 20, points: 9 });
		expect(stats).toEqual([
			["Played", 3],
			["Won", 2],
			["Drawn", 0],
			["Lost", 1],
			["Difference", "+20"],
			["Points", 9],
		]);
		expect(recordStats({ played: 0, won: 0, drawn: 0, lost: 0, pointsDiff: 0, points: 0 })[4]).toEqual(["Difference", 0]);
	});
});
