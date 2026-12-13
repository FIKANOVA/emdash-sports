// view/fixtures.ts: grouping by competition and day, the home page's
// featured match, a club's matches, pools and seasons.

import { describe, expect, it } from "vitest";

import { competitionMap } from "../src/lib/content";
import { byCompetition, byDay, clubCompetitions, clubMatches, homeMatches, inSeason, poolsOf } from "../src/lib/view/fixtures";
import { entry, fixture } from "./fakes";

const NOW = new Date("2026-12-13T12:00:00.000Z");

describe("byCompetition", () => {
	const competitions = competitionMap([entry("westmere-premiership", { name: "Westmere Premiership" })]);

	it("groups in the order competitions first appear, with headings and links", () => {
		const groups = byCompetition(
			[
				fixture("a", { competition: "westmere-sevens", season: "2026" }),
				fixture("b"),
				fixture("c", { competition: "westmere-sevens" }),
				fixture("d", { competition: "" }),
			],
			competitions,
		);
		expect(groups.map((g) => [g.slug, g.name, g.fixtures.length])).toEqual([
			["westmere-sevens", "westmere-sevens", 2],
			["westmere-premiership", "Westmere Premiership", 1],
			["", "Other matches", 1],
		]);
		expect(groups[0]).toMatchObject({ id: "comp-westmere-sevens", href: "/competitions/westmere-sevens", season: "2026" });
		expect(groups[2]).toMatchObject({ id: "comp-other", href: null });
	});
});

describe("byDay", () => {
	const sat1 = fixture("a", { date: "2026-11-21T06:00:00Z" });
	const sat2 = fixture("b", { date: "2026-11-21T08:00:00Z" });
	const sun = fixture("c", { date: "2026-11-22T06:00:00Z" });
	const tbc = fixture("d", { date: null });

	it("groups by day when some day has more than one match", () => {
		const { grouped, groups } = byDay([sat1, sat2, sun], "UTC");
		expect(grouped).toBe(true);
		expect(groups.map((g) => g.fixtures.length)).toEqual([2, 1]);
		expect(groups[0]?.label).toMatch(/^Saturday,? 21 November 2026$/);
		expect(groups[1]?.label).toMatch(/^Sunday,? 22 November 2026$/);
	});

	it("keeps one flat list when every day has one match", () => {
		const { grouped, groups } = byDay([sat1, sun], "UTC");
		expect(grouped).toBe(false);
		expect(groups).toEqual([{ label: null, fixtures: [sat1, sun] }]);
	});

	it("can be forced either way, and heads undated matches", () => {
		expect(byDay([sat1, sat2], "UTC", false).grouped).toBe(false);
		expect(byDay([tbc], "UTC", true).groups[0]?.label).toBe("Date to be confirmed");
	});
});

describe("homeMatches", () => {
	const live = fixture("live", { match_status: "live", date: "2026-12-13T11:00:00Z" });
	const next = [1, 2, 3, 4].map((n) => fixture(`next-${n}`, { date: `2026-12-2${n}T13:00:00Z` }));
	const results = [1, 2, 3, 4].map((n) => fixture(`done-${n}`, { match_status: "ft", date: `2026-11-0${n}T13:00:00Z` }));

	it("features the live match first", () => {
		const view = homeMatches([live, ...next], results, NOW);
		expect(view.featured).toBe(live);
		expect(view.comingUp.map((f) => f.slug)).toEqual(["next-1", "next-2", "next-3"]);
		expect(view.recent).toHaveLength(3);
	});

	it("features the next match, and leaves it out of the list below", () => {
		const view = homeMatches(next, results, NOW);
		expect(view.featured?.slug).toBe("next-1");
		expect(view.comingUp.map((f) => f.slug)).toEqual(["next-2", "next-3", "next-4"]);
	});

	it("features the latest result once the season is over", () => {
		const view = homeMatches([], results, NOW);
		expect(view.featured?.slug).toBe("done-1");
		expect(view.recent.map((f) => f.slug)).toEqual(["done-2", "done-3", "done-4"]);
	});

	it("features nothing without matches", () => {
		expect(homeMatches([], [], NOW)).toEqual({ featured: null, comingUp: [], recent: [] });
	});
});

describe("clubMatches", () => {
	const fixtures = [
		fixture("w", { home_team: "kestrelmoor", away_team: "brackenridge", match_status: "ft", home_score: 20, away_score: 10, date: "2026-09-05T13:00:00Z" }),
		fixture("d", { home_team: "brackenridge", away_team: "kestrelmoor", match_status: "ft", home_score: 15, away_score: 15, date: "2026-10-05T13:00:00Z" }),
		fixture("l", { home_team: "brackenridge", away_team: "millhaven", match_status: "ft", home_score: 30, away_score: 3, date: "2026-11-05T13:00:00Z" }),
		fixture("n", { home_team: "millhaven", away_team: "brackenridge", date: "2026-12-20T13:00:00Z" }),
		fixture("x", { home_team: "kestrelmoor", away_team: "millhaven", date: "2026-12-21T13:00:00Z" }),
	];

	it("finds the next match, recent results newest first, and the record against us", () => {
		const view = clubMatches(fixtures, "brackenridge", "kestrelmoor", NOW);
		expect(view.next?.slug).toBe("n");
		expect(view.recent.map((f) => f.slug)).toEqual(["l", "d", "w"]);
		expect(view.headToHead.map((f) => f.slug)).toEqual(["w", "d"]);
		expect(view.ourRecord).toEqual({ won: 1, drawn: 1, lost: 0 });
	});

	it("has no record against ourselves", () => {
		const view = clubMatches(fixtures, "kestrelmoor", "kestrelmoor", NOW);
		expect(view.headToHead).toEqual([]);
		expect(view.next?.slug).toBe("x");
	});

	it("keeps only the latest results asked for", () => {
		expect(clubMatches(fixtures, "brackenridge", null, NOW, 1).recent.map((f) => f.slug)).toEqual(["l"]);
	});
});

describe("clubCompetitions, poolsOf and inSeason", () => {
	const sevens = [
		fixture("a", { competition: "westmere-sevens", pool: null }),
		fixture("b", { competition: "westmere-sevens", pool: "Pool B" }),
		fixture("c", { competition: "westmere-sevens", pool: "Pool A", home_team: "millhaven", away_team: "saltmarsh" }),
		fixture("d"),
	];

	it("lists the competitions a club played in, with its pool", () => {
		expect([...clubCompetitions(sevens, "kestrelmoor")]).toEqual([
			["westmere-sevens", "Pool B"],
			["westmere-premiership", null],
		]);
	});

	it("lists distinct pools, sorted", () => {
		expect(poolsOf(sevens)).toEqual(["Pool A", "Pool B"]);
		expect(poolsOf([fixture("e")])).toEqual([]);
	});

	it("matches a season, counting matches without one", () => {
		expect(inSeason(fixture("f"), "westmere-premiership", "2026-27")).toBe(true);
		expect(inSeason(fixture("g", { season: "2025-26" }), "westmere-premiership", "2026-27")).toBe(false);
		expect(inSeason(fixture("h", { season: "" }), "westmere-premiership", "2026-27")).toBe(true);
		expect(inSeason(fixture("i"), "westmere-sevens", null)).toBe(false);
	});
});
