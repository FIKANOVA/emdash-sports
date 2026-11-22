import { describe, expect, it } from "vitest";
import { competitionFeed, fixtureEvent } from "../../src/calendar";
import { buildLookup } from "../../src/fixtures";
import { computeStandings } from "../../src/tables";
import { fixtureRow, result, siteFor } from "./helpers";

const slice = (competition = "Fictional League", season: string | null = "2026", group: string | null = null) => ({
	competition,
	season,
	group,
});

describe("computeStandings", () => {
	it("counts every fixture, not just the first 100 (0.1.x truncation bug)", async () => {
		const fixtures = Array.from({ length: 130 }, (_, i) =>
			i % 2 === 0 ? result("riverside", 20, "hillcrest", 10) : result("hillcrest", 15, "riverside", 15),
		);
		const { site } = await siteFor(fixtures);
		const table = computeStandings(site, slice(), []);
		expect(table.rows.find((r) => r.team.id === "riverside")?.played).toBe(130);
		expect(table.truncated).toBe(false);
	});

	it("uses rugby union 15s by default, with try and losing bonuses from recorded counts", async () => {
		const { site } = await siteFor([
			result("riverside", 32, "hillcrest", 27, { home_tries: 5, away_tries: 4 }),
			result("lakeside", 10, "northgate", 9),
		]);
		const t = computeStandings(site, slice(), []);
		expect(t.pack).toBe("rugby-union-15s");
		expect(t.scheme).toBe("rugby-union-15s-league");
		expect(t.packSource).toBe("default");
		const riv = t.rows.find((r) => r.team.id === "riverside");
		const hil = t.rows.find((r) => r.team.id === "hillcrest");
		expect(riv).toMatchObject({ won: 1, bonus: 1, points: 5 });
		// Lost by 5 with 4 tries: try bonus and losing bonus.
		expect(hil).toMatchObject({ lost: 1, bonus: 2, points: 2 });
		expect(riv?.team.name).toBe("Riverside RFC");
		expect(t.columns.map((c) => c.abbr)).toContain("B");
	});

	it("uses the sport pack chosen per competition in settings (football: 3/1/0, no bonus)", async () => {
		const { site } = await siteFor(
			[
				result("riverside", 3, "hillcrest", 1, { competition: "Five-a-side Cup", home_tries: 9 }),
				result("lakeside", 2, "riverside", 2, { competition: "Five-a-side Cup" }),
				result("riverside", 30, "lakeside", 3),
			],
			{ competitionPacks: "Five-a-side Cup = football" },
		);
		const cup = computeStandings(site, slice("five-a-side cup"), []);
		expect(cup.pack).toBe("football");
		expect(cup.packSource).toBe("settings");
		expect(cup.rows.find((r) => r.team.id === "riverside")).toMatchObject({ played: 2, won: 1, drawn: 1, points: 4, bonus: 0 });
		expect(cup.columns.map((c) => c.abbr)).toContain("GD");
		// The rugby competition on the same site is unaffected.
		expect(computeStandings(site, slice(), []).pack).toBe("rugby-union-15s");
	});

	it("honours a legacy per-fixture points_scheme", async () => {
		const { site } = await siteFor([result("riverside", 5, "hillcrest", 0, { points_scheme: "rugby-sevens-tournament" })]);
		const t = computeStandings(site, slice(), []);
		expect(t.pack).toBe("rugby-sevens");
		expect(t.rows.find((r) => r.team.id === "hillcrest")?.points).toBe(1);
	});

	it("derives the score from M4 events when no score was entered", async () => {
		const { site } = await siteFor([
			fixtureRow({
				competition: "Fictional League",
				season: "2026",
				match_status: "ft",
				home_team: "riverside",
				away_team: "hillcrest",
				events: [
					{ type: "try", team: "home" },
					{ type: "conversion", team: "home" },
					{ type: "penalty", team: "away" },
				],
			}),
		]);
		const riv = computeStandings(site, slice(), []).rows.find((r) => r.team.id === "riverside");
		expect(riv).toMatchObject({ pointsFor: 7, pointsAgainst: 3, won: 1 });
	});

	it("slices by season and group, and finds competitions by entry alias", async () => {
		const competitions = [{ id: "comp-1", slug: "fictional-league", status: "published", data: { name: "Fictional League" } }];
		const { site } = await siteFor(
			[
				result("riverside", 10, "hillcrest", 0, { competition: "comp-1", group: "A" }),
				result("lakeside", 10, "northgate", 0, { competition: "fictional-league", group: "B" }),
				result("ashford", 10, "kingsbridge", 0, { competition: "Fictional League", season: "2025" }),
			],
			{},
			{ competitions },
		);
		expect(computeStandings(site, slice("Fictional League"), []).rows).toHaveLength(4);
		expect(computeStandings(site, slice("comp-1", "2026", "A"), []).rows).toHaveLength(2);
		expect(computeStandings(site, slice("fictional-league", null), []).rows).toHaveLength(6);
		expect(computeStandings(site, slice("comp-1"), []).competitionName).toBe("Fictional League");
	});

	it("applies stored overrides for the slice only", async () => {
		const row = { played: 9, won: 9, drawn: 0, lost: 0, pointsFor: 300, pointsAgainst: 10, pointsDiff: 290, bonus: 9, points: 45 };
		const { site } = await siteFor([result("riverside", 10, "hillcrest", 0)]);
		const t = computeStandings(site, slice(), [
			{ competition: "Fictional League", teamId: "hillcrest", row },
			{ competition: "Fictional League", teamId: "riverside", season: "2025", row },
			{ competition: "Other", teamId: "riverside", row },
			{ junk: true },
		]);
		expect(t.rows[0]).toMatchObject({ team: { id: "hillcrest" }, points: 45, isOverride: true });
		expect(t.rows.find((r) => r.team.id === "riverside")?.isOverride).toBeUndefined();
	});

	it("leaves drafts out when publishedOnly is set", async () => {
		const draft = result("riverside", 10, "hillcrest", 0);
		draft.status = "draft";
		const { site } = await siteFor([draft, result("lakeside", 10, "northgate", 0)], { publishedOnly: true });
		expect(computeStandings(site, slice(), []).rows).toHaveLength(2);
	});
});

describe("calendar feeds", () => {
	it("lists dated fixtures in kick-off order with team names", async () => {
		const { site } = await siteFor([
			fixtureRow({ competition: "Fictional League", season: "2026", home_team: "lakeside", away_team: "riverside", date: "2026-04-08T14:00:00Z" }),
			fixtureRow({ competition: "Fictional League", season: "2026", home_team: "riverside", away_team: "hillcrest", date: "2026-04-01T14:00:00Z", venue: "Riverside Park" }),
			fixtureRow({ competition: "Fictional League", season: "2026", home_team: "ashford", away_team: "riverside" }),
			fixtureRow({ competition: "Fictional League", season: "2026", home_team: "ashford", away_team: "riverside", date: "not a date" }),
		]);
		const { ics, filename } = competitionFeed(site, slice());
		expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
		expect(ics.indexOf("Riverside RFC v Hillcrest Hawks")).toBeLessThan(ics.indexOf("Lakeside Lions v Riverside RFC"));
		expect(ics).toContain("X-WR-CALNAME:Fictional League 2026");
		expect(filename).toBe("Fictional-League-2026.ics");
	});

	it("builds a single-fixture event, or null when undated", async () => {
		const { site } = await siteFor([
			fixtureRow({ competition: "Fictional League", home_team: "riverside", away_team: "hillcrest", date: "2026-04-01T14:00:00Z" }),
			fixtureRow({ competition: "Fictional League", home_team: "riverside", away_team: "hillcrest" }),
		]);
		const lookup = buildLookup([]);
		const [dated, undated] = site.fixtures;
		expect(fixtureEvent(dated!, lookup)?.filename).toBe("Riverside-RFC-v-Hillcrest-Hawks.ics");
		expect(fixtureEvent(undated!, lookup)).toBeNull();
	});
});
