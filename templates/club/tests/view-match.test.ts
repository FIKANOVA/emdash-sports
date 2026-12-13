// view/match.ts: match card, hero, sections, statistics and timeline.

import { describe, expect, it } from "vitest";

import { packFor } from "../src/lib/sport";
import { matchCard, matchHero, matchSections, matchStats, matchTitle, namedPlayers, timeline } from "../src/lib/view/match";
import { CLUBS, fixture } from "./fakes";

const RUGBY = packFor("rugby-union-15s");
const NOW = new Date("2026-12-13T12:00:00.000Z");

const result = (home: number, away: number, extra: Record<string, unknown> = {}) =>
	fixture("r", { match_status: "ft", home_score: home, away_score: away, ...extra });

describe("matchTitle", () => {
	it("uses full names, or the slug for an unknown club", () => {
		expect(matchTitle(fixture("a"), CLUBS)).toBe("Kestrelmoor RFC v Brackenridge RFC");
		expect(matchTitle(fixture("b", { away_team: "saltmarsh" }), CLUBS)).toBe("Kestrelmoor RFC v saltmarsh");
	});
});

describe("matchCard", () => {
	it("shows short names and marks our win", () => {
		const card = matchCard(result(24, 10), CLUBS, "kestrelmoor");
		expect(card.title).toBe("Kestrelmoor RFC v Brackenridge RFC");
		expect(card.scored).toBe(true);
		expect(card.outcome).toBe("won");
		expect(card.sides.map((s) => [s.name, s.score, s.winner, s.loser])).toEqual([
			["Kestrelmoor", 24, true, false],
			["Brackenridge", 10, false, true],
		]);
		expect(card.flag).toBeNull();
		expect(card.linkLabel).toBe("Match centre");
	});

	it("marks a loss or a draw from the given club's side, and nothing for neutrals", () => {
		expect(matchCard(result(24, 10), CLUBS, "brackenridge").outcome).toBe("lost");
		expect(matchCard(result(10, 10), CLUBS, "kestrelmoor").outcome).toBe("drawn");
		expect(matchCard(result(10, 10), CLUBS, "kestrelmoor").sides.some((s) => s.winner || s.loser)).toBe(false);
		expect(matchCard(result(24, 10), CLUBS, "millhaven").outcome).toBeNull();
		expect(matchCard(result(24, 10), CLUBS).outcome).toBeNull();
	});

	it("flags live matches with a live score, and changed fixtures", () => {
		const live = matchCard(fixture("l", { match_status: "live", home_score: 7, away_score: 0 }), CLUBS, "kestrelmoor");
		expect(live).toMatchObject({ scored: true, outcome: null, flag: { tone: "live", label: "Live" }, linkLabel: "Follow live" });
		expect(matchCard(fixture("p", { match_status: "postponed" }), CLUBS).flag).toEqual({ tone: "warning", label: "Postponed" });
		expect(matchCard(fixture("u"), CLUBS).scored).toBe(false);
	});
});

describe("matchHero", () => {
	it("before kick-off: kick-off label, countdown and team colours", () => {
		const hero = matchHero(fixture("u", { date: "2026-12-20T13:00:00Z" }), CLUBS, NOW);
		expect(hero).toMatchObject({ scored: false, status: "Kick-off", countdown: true, heading: "Next match", detailsLabel: "Match details" });
		expect(hero.home.style).toBe("--team:#17603F;--team-ink:#FFFFFF");
		expect(hero.away.short).toBe("Brackenridge");
	});

	it("no countdown once kick-off has passed", () => {
		expect(matchHero(fixture("u", { date: "2026-12-13T11:00:00Z" }), CLUBS, NOW).countdown).toBe(false);
	});

	it("after the match: score, full time and the report", () => {
		const hero = matchHero(result(24, 10), CLUBS, NOW);
		expect(hero).toMatchObject({ scored: true, status: "Full time", heading: "Latest result", detailsLabel: "Read the match report" });
	});

	it("live", () => {
		const hero = matchHero(fixture("l", { match_status: "live", home_score: 0, away_score: 3 }), CLUBS, NOW);
		expect(hero).toMatchObject({ scored: true, status: "Live", heading: "Live now", detailsLabel: "Follow the match" });
	});
});

const EVENTS = [
	{ type: "try", team: "home", minute: 11, period: 1, playerName: "Joel Ambrose" },
	{ type: "conversion", team: "home", minute: 12, period: 1, playerName: "Rafe Delacourt" },
	{ type: "yellow_card", team: "away", minute: 30, period: 1 },
	{ type: "penalty", team: "away", minute: 50, period: 2 },
];

describe("matchSections and namedPlayers", () => {
	it("lists timeline and statistics only with events, and the report when there is one", () => {
		expect(matchSections(fixture("a", { events: EVENTS }), true).map((s) => s.id)).toEqual(["timeline", "statistics", "report"]);
		expect(matchSections(fixture("b"), false)).toEqual([]);
	});

	it("names each player once", () => {
		const f = fixture("a", { events: [...EVENTS, { type: "try", team: "home", minute: 70, playerName: "Joel Ambrose" }] });
		expect(namedPlayers(f)).toEqual(["Joel Ambrose", "Rafe Delacourt"]);
	});
});

describe("matchStats", () => {
	it("counts the event types that happened, with bar shares", () => {
		const stats = matchStats(fixture("a", { events: EVENTS }), CLUBS, RUGBY);
		expect(stats.rows.map((r) => [r.label, r.home, r.away])).toEqual([
			["Try", 1, 0],
			["Conversion", 1, 0],
			["Penalty goal", 0, 1],
			["Yellow card", 0, 1],
		]);
		expect(stats.rows[0]).toMatchObject({ homeShare: 100, awayShare: 0 });
		expect(stats.homeName).toBe("Kestrelmoor");
		expect(stats.style).toBe("--home:#17603F;--away:#FFD400");
	});
});

describe("timeline", () => {
	const squad = new Map([["Joel Ambrose", { slug: "joel-ambrose", number: 7, position: "Flanker" }]]);
	const rows = timeline(fixture("a", { match_status: "ft", events: EVENTS }), CLUBS, RUGBY, squad);

	it("splits events by period, with half time and full time scores", () => {
		const markers = rows.filter((r) => r.kind === "marker").map((r) => (r.kind === "marker" ? [r.label, r.score] : null));
		expect(markers).toEqual([
			["First half", null],
			["Half time", { home: 7, away: 0 }],
			["Second half", null],
			["Full time", { home: 7, away: 3 }],
		]);
	});

	it("gives each event its label, icon, minute, player and running score", () => {
		const events = rows.filter((r) => r.kind === "event");
		const [tryRow, , card] = events;
		expect(tryRow).toMatchObject({
			label: "Try",
			icon: "try",
			iconName: "try",
			minute: "11′",
			playerName: "Joel Ambrose",
			player: { slug: "joel-ambrose", number: 7 },
			sideName: "Kestrelmoor",
			style: "--side:#17603F",
			score: { home: 5, away: 0 },
		});
		expect(card).toMatchObject({ label: "Yellow card", iconName: "card", score: null, player: undefined });
	});

	it("has no full-time marker before the match is over", () => {
		const live = timeline(fixture("b", { match_status: "live", events: EVENTS.slice(0, 1) }), CLUBS, RUGBY);
		expect(live.map((r) => (r.kind === "marker" ? r.label : r.label))).toEqual(["First half", "Try"]);
	});

	it("is empty without events", () => {
		expect(timeline(fixture("c"), CLUBS, RUGBY)).toEqual([]);
	});
});
