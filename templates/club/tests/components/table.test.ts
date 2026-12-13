// Render tests: league tables, pool tables and the form guide.
import { describe, expect, it } from "vitest";

import CompetitionTable from "../../src/components/table/CompetitionTable.astro";
import StandingsTable from "../../src/components/table/StandingsTable.astro";
import FormGuide from "../../src/components/ui/FormGuide.astro";
import { toCompetition } from "../../src/lib/content";
import type { Standings, StandingsResult, StandingsRow } from "../../src/lib/standings";
import { parseZones } from "../../src/lib/zones";
import { CLUBS, entry, fixture } from "../fakes";
import { literalColours, render, text } from "./render";

function row(slug: string, name: string, points: number): StandingsRow {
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
	};
}

function table(rows: StandingsRow[]): Standings {
	return {
		competition: "westmere-premiership",
		competitionName: "Westmere Premiership",
		season: "2026-27",
		pack: "rugby-union-15s",
		scheme: "standard",
		columns: [
			{ abbr: "P", label: "Played", field: "played" },
			{ abbr: "PD", label: "Points difference", field: "pointsDiff" },
			{ abbr: "Pts", label: "Table points", field: "points" },
		],
		rows,
		computedAt: "2026-12-13T09:15:00.000Z",
		truncated: false,
	};
}

const OK: StandingsResult = { ok: true, table: table([row("kestrelmoor", "Kestrelmoor RFC", 9), row("brackenridge", "Brackenridge RFC", 5)]) };
const ZONES = parseZones("1: Champions; 2: Relegation play-off");

describe("StandingsTable", () => {
	it("is a captioned table with column and row headers", async () => {
		const r = await render(StandingsTable, { result: OK, clubs: CLUBS, homeClub: "kestrelmoor", zones: ZONES });
		expect(r.all("table")).toHaveLength(1);
		expect(text(r.one("caption"))).toBe("Westmere Premiership");
		const heads = r.all("thead th");
		expect(heads.every((th) => th.getAttribute("scope") === "col")).toBe(true);
		expect(heads.map((th) => text(th))).toEqual(["Pos", "Team", "P", "PD", "Pts"]);
		// Abbreviations are expanded for screen readers.
		expect(r.all("thead abbr").map((a) => a.getAttribute("title"))).toEqual(["Position", "Played", "Points difference", "Table points"]);

		const rows = r.all("tbody tr");
		expect(rows).toHaveLength(2);
		const teams = r.all("tbody th");
		expect(teams.every((th) => th.getAttribute("scope") === "row")).toBe(true);
		expect(teams.map((th) => th.querySelector("a")?.getAttribute("href"))).toEqual(["/clubs/kestrelmoor", "/clubs/brackenridge"]);
		expect(text(teams[0]?.querySelector(".name-full"))).toBe("Kestrelmoor RFC");
		expect(rows.map((tr) => [...tr.querySelectorAll("td")].map((td) => text(td)))).toEqual([
			["1, Champions", "3", "+20", "9"],
			["2, Relegation play-off", "3", "+20", "5"],
		]);
	});

	it("marks our club's row and draws zones from tokens", async () => {
		const r = await render(StandingsTable, { result: OK, clubs: CLUBS, homeClub: "kestrelmoor", zones: ZONES });
		const [ours, theirs] = r.all("tbody tr");
		expect(ours?.classList.contains("ours")).toBe(true);
		expect(theirs?.classList.contains("ours")).toBe(false);
		expect(ours?.getAttribute("style")).toMatch(/^--zone-color:var\(--[\w-]+\)$/);
		expect(literalColours(r)).toEqual([]);
	});

	it("adds a Last 5 column with spoken form when fixtures are given", async () => {
		const played = [
			fixture("a", { match_status: "ft", home_score: 20, away_score: 10, date: "2026-10-01T13:00:00.000Z" }),
			fixture("b", { match_status: "ft", home_score: 10, away_score: 10, date: "2026-10-08T13:00:00.000Z" }),
		];
		const r = await render(StandingsTable, { result: OK, clubs: CLUBS, fixtures: played });
		expect(text(r.all("thead th").at(-1))).toBe("Last 5");
		expect(text(r.one("tbody tr .col-form .visually-hidden"))).toBe("Last 2, oldest first: Won, Drawn");
	});

	it("empty state: no table until the first result", async () => {
		const r = await render(StandingsTable, { result: { ok: true, table: table([]) }, clubs: CLUBS });
		expect(r.all("table")).toHaveLength(0);
		expect(text(r.one("p.empty"))).toBe("The table appears once the first result is in.");
	});

	it("shows the plugin's message when there is no table", async () => {
		const r = await render(StandingsTable, { result: { ok: false, message: "No standings for this competition yet." }, clubs: CLUBS });
		expect(r.all("table")).toHaveLength(0);
		expect(text(r.one("p.empty"))).toBe("No standings for this competition yet.");
	});
});

describe("CompetitionTable", () => {
	it("one captioned table per pool, and a single zone key", async () => {
		const competition = toCompetition(entry("westmere-sevens", { name: "Westmere Sevens", sport: "rugby-sevens", zones: "1-2: Cup quarter-finals" }));
		const tables = {
			hasPools: true,
			tables: [
				{ pool: "Pool A", result: OK },
				{ pool: "Pool B", result: OK },
			],
		};
		const r = await render(CompetitionTable, { competition, clubs: CLUBS, fixtures: [], homeClub: "kestrelmoor", tables });
		expect(r.all("table")).toHaveLength(2);
		expect(r.all("caption").map((c) => text(c))).toEqual(["Westmere Sevens Pool A", "Westmere Sevens Pool B"]);
		// Pool tables leave out form; the key is shown once under all pools.
		expect(r.all("th.col-form")).toHaveLength(0);
		expect(text(r.document.body)).toContain("Cup quarter-finals");
		expect(literalColours(r)).toEqual([]);
	});
});

describe("FormGuide", () => {
	it("one icon per result, written out for screen readers", async () => {
		const r = await render(FormGuide, { results: ["W", "L", "D"] });
		expect(text(r.one(".visually-hidden"))).toBe("Last 3, oldest first: Won, Lost, Drawn");
		expect(r.all(".form-dot").map((d) => d.className.split(" ").find((c) => c.startsWith("form-") && c !== "form-dot"))).toEqual([
			"form-won",
			"form-lost",
			"form-drawn",
		]);
		expect(r.all("svg").every((svg) => svg.getAttribute("aria-hidden") === "true")).toBe(true);
		expect(literalColours(r)).toEqual([]);
	});

	it("says so when there are no results", async () => {
		const r = await render(FormGuide, { results: [] });
		expect(text(r.one(".visually-hidden"))).toBe("No results yet");
		expect(r.all(".form-dot")).toHaveLength(0);
	});
});
