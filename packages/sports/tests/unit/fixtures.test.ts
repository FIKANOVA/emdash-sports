import { describe, expect, it } from "vitest";
import { buildLookup, competitionCanon, toFixture, toStatus } from "../../src/fixtures";
import { clubRows, fixtureRow } from "./helpers";

const teams = buildLookup(clubRows());
const noCompetitions = competitionCanon(new Map());

describe("toFixture", () => {
	it("maps a 0.1.x-shaped row: direct score, try counts, raw team ids", () => {
		const row = fixtureRow({
			competition: "Fictional League",
			season: 2026,
			group: "A",
			match_status: "completed",
			home_team: "riverside",
			away_team: "club-2",
			home_score: "24",
			away_score: 17,
			home_tries: 4,
			date: "2026-03-01T14:00:00Z",
			venue: "Riverside Park",
		});
		const f = toFixture(row, teams, noCompetitions);
		expect(f).not.toBeNull();
		expect(f?.match).toMatchObject({
			competition: "text:fictional league",
			season: "2026",
			group: "A",
			status: "ft",
			score: { home: 24, away: 17 },
			counts: { home: { try: 4 }, away: null },
		});
		// The id stays the stored reference; name and slug come from the teams collection.
		expect(f?.match.home).toEqual({ id: "riverside", name: "Riverside RFC", slug: "riverside", logo: null });
		expect(f?.match.away).toMatchObject({ id: "club-2", name: "Hillcrest Hawks" });
		expect(f?.start).toBe("2026-03-01T14:00:00Z");
		expect(f?.venue).toBe("Riverside Park");
	});

	it("leaves the score empty when either side is missing", () => {
		const f = toFixture(fixtureRow({ competition: "C", home_score: 10, away_score: "" }), teams, noCompetitions);
		expect(f?.match.score).toBeNull();
	});

	it("reads M4 match events from an array or a JSON string and drops invalid ones", () => {
		const events = [
			{ type: "try", team: "home", playerName: "A. Player", minute: 12 },
			{ type: "conversion", team: "home" },
			{ type: "try", team: "nobody" },
			"junk",
		];
		const a = toFixture(fixtureRow({ competition: "C", events }), teams, noCompetitions);
		const b = toFixture(fixtureRow({ competition: "C", events: JSON.stringify(events) }), teams, noCompetitions);
		expect(a?.match.events).toHaveLength(2);
		expect(b?.match.events).toEqual(a?.match.events);
		expect(a?.match.events?.[0]).toMatchObject({ type: "try", team: "home", playerName: "A. Player", minute: 12 });
		expect(toFixture(fixtureRow({ competition: "C", events: "{not json" }), teams, noCompetitions)?.match.events).toBeNull();
	});

	it("accepts object references and the pool alias", () => {
		const f = toFixture(
			fixtureRow({ competition: { id: "comp-9", name: "Cup" }, pool: "B", home_team: { id: "x", name: "Visitors XV" } }),
			teams,
			noCompetitions,
		);
		expect(f?.competitionRaw).toBe("comp-9");
		expect(f?.match.group).toBe("B");
		expect(f?.match.home).toMatchObject({ id: "x", name: "Visitors XV" });
		expect(f?.match.away).toBeNull();
	});

	it("skips rows with no competition", () => {
		expect(toFixture(fixtureRow({ home_team: "riverside" }), teams, noCompetitions)).toBeNull();
	});

	it("canonicalises competitions through the competitions collection", () => {
		const canon = competitionCanon(
			buildLookup([{ id: "comp-1", slug: "fictional-league", status: "published", data: { title: "Fictional League" } }]),
		);
		expect(canon("comp-1")).toBe("entry:comp-1");
		expect(canon("fictional-league")).toBe("entry:comp-1");
		expect(canon("FICTIONAL LEAGUE")).toBe("entry:comp-1");
		expect(canon("Other Cup")).toBe("text:other cup");
	});
});

describe("toStatus", () => {
	it.each([
		["ft", "ft"],
		["Full-Time", "ft"],
		["result", "ft"],
		["in-play", "live"],
		["postponed", "cancelled"],
		["", "upcoming"],
		[undefined, "upcoming"],
	])("%s -> %s", (raw, expected) => {
		expect(toStatus(raw)).toBe(expected);
	});
});
