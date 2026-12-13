// view/club.ts, view/squad.ts and view/posts.ts: club colours and facts,
// squads, news and event summaries.

import { describe, expect, it } from "vitest";

import { toClub } from "../src/lib/content";
import { clubFacts, clubHeroStyle, siteStyle } from "../src/lib/view/club";
import { eventSummary, storySummary } from "../src/lib/view/posts";
import { squadByName, squadList } from "../src/lib/view/squad";
import { CLUBS, entry } from "./fakes";

describe("view/club", () => {
	it("puts our club's colours and kit on the page", () => {
		const { style, themeColour } = siteStyle(CLUBS.get("kestrelmoor") ?? null);
		expect(themeColour).toBe("#17603F");
		expect(style).toContain("--club:#17603F;--club-2:#FFFFFF;--on-club:#FFFFFF;--kit:repeating-linear-gradient(180deg");
	});

	it("uses the default colours without a club", () => {
		expect(siteStyle(null)).toEqual({
			style:
				"--club:#17603F;--club-2:#FFFFFF;--on-club:#FFFFFF;--kit:#17603F;" +
				"--club-panel:#12402E;--on-club-panel:#FFFFFF;--on-club-panel-muted:#ACBCB6;--club-panel-accent:#254F3F",
			themeColour: "#17603F",
		});
	});

	it("gives a club page its colours", () => {
		const club = CLUBS.get("brackenridge");
		if (!club) throw new Error("missing club");
		expect(clubHeroStyle(club)).toBe("--team:#FFD400;--team-ink:#142229;--team-kit:#FFD400");
	});

	it("lists the facts a club has", () => {
		const club = toClub(entry("kestrelmoor", { name: "Kestrelmoor RFC", home_ground: "Heathside Park", founded: 1891, colours: "Green and white" }));
		expect(clubFacts(club)).toEqual(["Heathside Park", "Founded 1891", "Green and white"]);
		expect(clubFacts(toClub(entry("x", { name: "X" })))).toEqual([]);
	});
});

describe("view/squad", () => {
	const players = [
		entry("no-number", { name: "Bram Vasquez", team: "senior" }),
		entry("ten", { name: "Rafe Delacourt", squad_number: 10, position: "Fly-half" }),
		entry("seven", { name: "Joel Ambrose", squad_number: "7", position: "Flanker" }),
	];

	it("orders the squad by number, players without one last", () => {
		expect(squadList(players).map((p) => [p.slug, p.number])).toEqual([
			["seven", 7],
			["ten", 10],
			["no-number", null],
		]);
	});

	it("indexes players by name for the match centre", () => {
		const squad = squadByName([...players, entry("nameless", {})]);
		expect(squad.get("Joel Ambrose")).toEqual({ slug: "seven", number: 7, position: "Flanker" });
		expect(squad.size).toBe(3);
	});
});

describe("view/posts", () => {
	it("summarises a story, reading either date field", () => {
		expect(storySummary(entry("round-six", { title: "Round six", excerpt: "A win.", published_at: "2026-11-15T10:00:00Z" }))).toEqual({
			slug: "round-six",
			title: "Round six",
			excerpt: "A win.",
			published: "2026-11-15T10:00:00Z",
		});
		expect(storySummary(entry("old", { title: "Old", publishedAt: "2026-01-01" })).published).toBe("2026-01-01");
	});

	it("summarises an event, ignoring a date that cannot be read", () => {
		const open = eventSummary(entry("open-night", { title: "Open night", event_date: "2026-12-03T16:00:00Z", venue: "Heathside Park" }));
		expect(open.start?.toISOString()).toBe("2026-12-03T16:00:00.000Z");
		expect(open.venue).toBe("Heathside Park");
		expect(eventSummary(entry("bad", { event_date: "soon" })).start).toBeNull();
		expect(eventSummary(entry("none", {})).start).toBeNull();
	});
});
