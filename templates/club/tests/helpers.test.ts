// The small helpers in src/lib: content readers, kit colours, zones, form,
// formatting, sport packs and table cells.

import { describe, expect, it } from "vitest";

import { byDate, clubMap, clubName, hexColour, homeClub, involvesClub, isResult, isUpcoming, num, text, toCompetition, toFixture } from "../src/lib/content";
import { formFor, FORM_WORDS } from "../src/lib/form";
import { eventLabel, formatDay, formatLongDate, formatLongDayHeading, formatMonth, formatTime, plainText } from "../src/lib/format";
import { contrast, DEFAULT_PRIMARY, inkOn, kitBackground, kitOf, monogram } from "../src/lib/kit";
import { eventInfo, mainScoringEvent, packFor, periodName, runningScores, topScorers } from "../src/lib/sport";
import { cell, sportsRouteUrl, type StandingsRow } from "../src/lib/standings";
import { parseZones, zoneColour, zoneFor } from "../src/lib/zones";
import { CLUBS, entry, fixture } from "./fakes";

describe("content readers", () => {
	it("reads text and numbers defensively", () => {
		expect(text("  Heathside Park ")).toBe("Heathside Park");
		expect(text("   ")).toBeNull();
		expect(text(1891)).toBe("1891");
		expect(text(null)).toBeNull();
		expect(num("12")).toBe(12);
		expect(num("")).toBeNull();
		expect(num("twelve")).toBeNull();
		expect(num(undefined)).toBeNull();
	});

	it("lets only #rrggbb colours through, upper-cased", () => {
		expect(hexColour("#17603f")).toBe("#17603F");
		expect(hexColour("red")).toBeNull();
		expect(hexColour("#fff")).toBeNull();
		expect(hexColour("#17603f;background:url(x)")).toBeNull();
	});

	it("maps clubs and finds ours, or the first", () => {
		const map = clubMap([entry("a", { name: "A" }), entry("b", { name: "B", is_home_club: 1 })]);
		expect(homeClub(map)?.slug).toBe("b");
		expect(homeClub(clubMap([entry("a", { name: "A" })]))?.slug).toBe("a");
		expect(homeClub(new Map())).toBeNull();
		expect(clubName(CLUBS, "kestrelmoor")).toBe("Kestrelmoor RFC");
		expect(clubName(CLUBS, "kestrelmoor", true)).toBe("Kestrelmoor");
		expect(clubName(CLUBS, "saltmarsh")).toBe("saltmarsh");
	});

	it("reads a competition", () => {
		expect(toCompetition(entry("cup", { season: "2026", zones: "1: Winner" }))).toMatchObject({
			slug: "cup",
			name: "cup",
			season: "2026",
			sport: null,
			zones: "1: Winner",
		});
	});

	it("reads a fixture: status spellings, pool or group, events in minute order", () => {
		const f = toFixture(
			entry("m", {
				date: "2026-09-05T13:00:00Z",
				home_team: "kestrelmoor",
				away_team: "brackenridge",
				match_status: "Completed",
				group: "Pool A",
				home_score: "24",
				events: JSON.stringify([
					{ type: "try", team: "away", minute: 30 },
					{ type: "try", team: "home", minute: 3, playerName: "Joel Ambrose" },
					{ type: "try", team: "neither" },
					"junk",
				]),
			}),
		);
		expect(f.status).toBe("ft");
		expect(f.pool).toBe("Pool A");
		expect(f.homeScore).toBe(24);
		expect(f.awayScore).toBeNull();
		expect(f.events.map((e) => e.minute)).toEqual([3, 30]);
		expect(toFixture(entry("n", { events: "{not json", date: "not a date" }))).toMatchObject({ events: [], date: null, status: "upcoming" });
	});

	it("tells results from upcoming matches", () => {
		const now = new Date("2026-12-13T12:00:00Z");
		expect(isResult(fixture("a", { match_status: "ft" }))).toBe(true);
		expect(isUpcoming(fixture("a", { date: "2026-12-13T10:00:00Z" }), now)).toBe(true);
		expect(isUpcoming(fixture("a", { date: "2026-12-13T08:00:00Z" }), now)).toBe(false);
		expect(isUpcoming(fixture("a", { date: "2026-12-01T08:00:00Z", match_status: "postponed" }), now)).toBe(true);
		expect(isUpcoming(fixture("a", { match_status: "cancelled" }), now)).toBe(false);
		expect(isUpcoming(fixture("a", { date: null }), now)).toBe(true);
	});

	it("knows which matches are ours, and sorts by date", () => {
		expect(involvesClub(fixture("a"), "kestrelmoor")).toBe(true);
		expect(involvesClub(fixture("a", { home_team: "millhaven" }), "kestrelmoor")).toBe(false);
		expect(involvesClub(fixture("a", { home_team: "millhaven", team: "kestrelmoor-senior" }), "kestrelmoor")).toBe(true);
		expect(involvesClub(fixture("a", { home_team: "millhaven" }), null)).toBe(true);
		const later = fixture("b", { date: "2026-12-30T00:00:00Z" });
		const sooner = fixture("c", { date: "2026-12-01T00:00:00Z" });
		expect([later, sooner].sort(byDate)).toEqual([sooner, later]);
	});
});

describe("kit", () => {
	it("works out contrast and the readable ink", () => {
		expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
		expect(contrast("#FFFFFF", "#FFFFFF")).toBe(1);
		expect(inkOn("#17603F")).toBe("#FFFFFF");
		expect(inkOn("#FFD400")).toBe("#142229");
		// Mid grey: neither white nor the near-black reaches 4.5:1, black does.
		expect(inkOn("#777777")).toBe("#000000");
	});

	it("falls back to the default kit, and to plain for unknown patterns", () => {
		expect(kitOf(null)).toEqual({ primary: DEFAULT_PRIMARY, secondary: "#FFFFFF", pattern: "plain", ink: "#FFFFFF" });
		expect(kitOf(CLUBS.get("kestrelmoor")).pattern).toBe("hoops");
	});

	it("draws each kit pattern", () => {
		const kit = { primary: "#111111", secondary: "#EEEEEE", ink: "#FFFFFF" };
		expect(kitBackground({ ...kit, pattern: "plain" })).toBe("#111111");
		expect(kitBackground({ ...kit, pattern: "hoops" }, "2px")).toBe("repeating-linear-gradient(180deg, #111111 0 2px, #EEEEEE 2px calc(2px * 2))");
		expect(kitBackground({ ...kit, pattern: "stripes" })).toContain("90deg");
		expect(kitBackground({ ...kit, pattern: "halves" })).toBe("linear-gradient(90deg, #111111 0 50%, #EEEEEE 50% 100%)");
	});

	it("makes a monogram without club words", () => {
		expect(monogram("Larkspur Vale RFC")).toBe("LV");
		expect(monogram("Kestrelmoor")).toBe("KE");
		expect(monogram("The Old Mill Town Club")).toBe("OMT");
		expect(monogram("RFC")).toBe("RF");
	});
});

describe("zones", () => {
	it("parses zones, giving relegation the danger tone", () => {
		expect(parseZones("1-4: Semi-finals; 5: Plate\n6: Relegation play-off")).toEqual([
			{ from: 1, to: 4, label: "Semi-finals", tone: "first" },
			{ from: 5, to: 5, label: "Plate", tone: "second" },
			{ from: 6, to: 6, label: "Relegation play-off", tone: "danger" },
		]);
	});

	it("skips malformed parts and non-text", () => {
		expect(parseZones("4-1: Backwards; nonsense; 0: Zero; 2: Fine")).toEqual([{ from: 2, to: 2, label: "Fine", tone: "first" }]);
		expect(parseZones(null)).toEqual([]);
	});

	it("finds a position's zone and its colour token", () => {
		const zones = parseZones("1-2: Top");
		expect(zoneFor(zones, 2)?.label).toBe("Top");
		expect(zoneFor(zones, 3)).toBeNull();
		expect(zoneColour("danger")).toBe("var(--zone-danger)");
	});
});

describe("form", () => {
	const slice = { competition: "westmere-premiership", season: "2026-27" };
	const games = [
		fixture("1", { match_status: "ft", home_score: 10, away_score: 5 }),
		fixture("2", { match_status: "ft", home_score: 5, away_score: 5 }),
		fixture("3", { match_status: "ft", home_team: "brackenridge", away_team: "kestrelmoor", home_score: 30, away_score: 5 }),
		fixture("4", { match_status: "ft", home_score: 1, away_score: 0, season: "2025-26" }),
		fixture("5", { match_status: "upcoming" }),
		fixture("6", { match_status: "ft", home_score: 9, away_score: 0, competition: "westmere-sevens" }),
	];

	it("gives the last results, oldest first, in one competition and season", () => {
		expect(formFor(games, "kestrelmoor", slice)).toEqual(["W", "D", "L"]);
		expect(formFor(games, "brackenridge", slice)).toEqual(["L", "D", "W"]);
		expect(formFor(games, "kestrelmoor", slice, 2)).toEqual(["D", "L"]);
		expect(formFor(games, "millhaven", slice)).toEqual([]);
	});

	it("filters by pool when given", () => {
		const pooled = [fixture("p", { match_status: "ft", home_score: 1, away_score: 0, pool: "Pool A" })];
		expect(formFor(pooled, "kestrelmoor", { ...slice, pool: "Pool B" })).toEqual([]);
		expect(formFor(pooled, "kestrelmoor", { ...slice, pool: "Pool A" })).toEqual(["W"]);
		expect(FORM_WORDS.D).toBe("Drawn");
	});
});

describe("format", () => {
	const date = new Date("2026-09-05T13:00:00Z");

	it("formats in the club's time zone, with UTC for unknown zones", () => {
		// ICU versions differ on the comma after the weekday.
		expect(formatDay(date, "Europe/London")).toMatch(/^Sat,? 5 Sept 2026$/);
		expect(formatTime(date, "Europe/London")).toBe("14:00");
		expect(formatTime(date, "Not/AZone")).toBe("13:00");
		expect(formatTime(date)).toBe("13:00");
		expect(formatLongDate(date, "UTC")).toBe("5 September 2026");
		expect(formatMonth(date, "UTC")).toBe("September 2026");
		expect(formatLongDayHeading(date, "UTC")).toMatch(/^Saturday,? 5 September 2026$/);
	});

	it("labels event types, known or not", () => {
		expect(eventLabel("drop_goal")).toBe("Drop goal");
		expect(eventLabel("sin-bin")).toBe("Sin bin");
	});

	it("makes a plain excerpt from Portable Text", () => {
		const blocks = [{ children: [{ text: "Kestrelmoor  won" }, { text: "at home." }] }, "junk", { children: "x" }];
		expect(plainText(blocks)).toBe("Kestrelmoor won at home.");
		expect(plainText(blocks, 12)).toBe("Kestrelmoor…");
		expect(plainText(null)).toBe("");
	});
});

describe("sport", () => {
	const rugby = packFor("rugby-union-15s");

	it("falls back to rugby union for an unknown or missing sport", () => {
		expect(packFor(null).id).toBe("rugby-union-15s");
		expect(packFor("curling").id).toBe("rugby-union-15s");
		expect(packFor("football").id).toBe("football");
	});

	it("describes events, known or not", () => {
		expect(eventInfo(rugby, "try")).toEqual({ label: "Try", points: 5, icon: "try" });
		expect(eventInfo(rugby, "yellow_card").icon).toBe("yellow");
		expect(eventInfo(rugby, "sin_bin")).toEqual({ label: "Sin bin", points: 0, icon: "other" });
	});

	it("keeps a running score", () => {
		const events = [
			{ type: "try", team: "home" as const, minute: 3, period: 1, playerName: null },
			{ type: "penalty", team: "away" as const, minute: 9, period: 1, playerName: null },
			{ type: "conversion", team: "home" as const, minute: 4, period: 1, playerName: null },
		];
		expect(runningScores(rugby, events)).toEqual([
			{ home: 5, away: 0 },
			{ home: 5, away: 3 },
			{ home: 7, away: 3 },
		]);
	});

	it("names periods and the main scoring event", () => {
		expect(periodName(rugby, 1)).toBe("First half");
		expect(periodName(rugby, 2)).toBe("Second half");
		expect(periodName(rugby, 5)).toBe("Extra half");
		expect(periodName({ ...rugby, periods: { count: 4, minutes: 15, label: "Quarter" } }, 3)).toBe("Quarter 3");
		expect(mainScoringEvent(rugby)).toEqual({ id: "try", label: "Try" });
		expect(mainScoringEvent({ ...rugby, eventTypes: [] })).toBeNull();
	});

	it("ranks top scorers from finished matches", () => {
		const fixtures = [
			{ status: "ft", home: "kestrelmoor", away: "brackenridge", events: [
				{ type: "try", team: "home" as const, minute: 1, period: 1, playerName: "Joel Ambrose" },
				{ type: "try", team: "home" as const, minute: 2, period: 1, playerName: "Joel Ambrose" },
				{ type: "try", team: "away" as const, minute: 3, period: 1, playerName: "Ada Brook" },
				{ type: "conversion", team: "home" as const, minute: 4, period: 1, playerName: "Rafe Delacourt" },
				{ type: "try", team: "away" as const, minute: 5, period: 1, playerName: null },
			] },
			{ status: "upcoming", home: "kestrelmoor", away: "millhaven", events: [{ type: "try", team: "home" as const, minute: 1, period: 1, playerName: "Zed" }] },
		];
		expect(topScorers(rugby, fixtures)).toEqual([
			{ name: "Joel Ambrose", club: "kestrelmoor", count: 2 },
			{ name: "Ada Brook", club: "brackenridge", count: 1 },
		]);
		expect(topScorers(rugby, fixtures, 1)).toHaveLength(1);
	});
});

describe("standings helpers", () => {
	const row: StandingsRow = {
		team: { id: "1", name: "Kestrelmoor", slug: "kestrelmoor", logo: null },
		played: 5,
		won: 4,
		drawn: 0,
		lost: 1,
		pointsFor: 120,
		pointsAgainst: 80,
		pointsDiff: 40,
		bonus: 2,
		points: 18,
		counts: { try: 14 },
	};

	it("reads a cell by field or event count", () => {
		expect(cell(row, { abbr: "P", label: "Played", field: "played" })).toBe(5);
		expect(cell(row, { abbr: "PD", label: "Difference", field: "pointsDiff" })).toBe("+40");
		expect(cell(row, { abbr: "T", label: "Tries", eventCount: "try" })).toBe(14);
		expect(cell(row, { abbr: "D", label: "Drop goals", eventCount: "drop_goal" })).toBe(0);
		expect(cell(row, { abbr: "?", label: "Nothing" })).toBe("");
	});

	it("builds the Sports plugin's route address, leaving out empty parameters", () => {
		const url = sportsRouteUrl(new URL("https://club.example/table"), "standings", { competition: "westmere-sevens", season: null, group: "Pool A" });
		expect(url.href).toBe("https://club.example/_emdash/api/plugins/sports/standings?competition=westmere-sevens&group=Pool+A");
	});
});
