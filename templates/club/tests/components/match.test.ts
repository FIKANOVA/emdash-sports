// Render tests: the match hero and the match card.
import { describe, expect, it } from "vitest";

import MatchCard from "../../src/components/match/MatchCard.astro";
import MatchGrid from "../../src/components/match/MatchGrid.astro";
import MatchHero from "../../src/components/match/MatchHero.astro";
import { CLUBS, fixture } from "../fakes";
import { literalColours, render, text } from "./render";

const RESULT = fixture("r6-kestrelmoor-v-brackenridge", {
	match_status: "ft",
	home_score: 24,
	away_score: 17,
	round: "Round 6",
	venue: "Heathside Park",
	date: "2026-11-14T14:00:00.000Z",
});
// Far enough ahead that the hero always shows its countdown.
const NEXT = fixture("r12-brackenridge-v-kestrelmoor", {
	home_team: "brackenridge",
	away_team: "kestrelmoor",
	date: "2099-03-06T15:00:00.000Z",
});

describe("MatchHero", () => {
	it("match page: a hidden h1 names the match and the score has a spoken label", async () => {
		const r = await render(MatchHero, { fixture: RESULT, clubs: CLUBS, timeZone: "UTC", competition: "Westmere Premiership" });
		const section = r.one("section.mh");
		const h1 = r.one("h1");
		expect(section.getAttribute("aria-labelledby")).toBe(h1.id);
		expect(text(h1)).toBe("Kestrelmoor RFC v Brackenridge RFC");
		expect(r.one(".mh-score").getAttribute("aria-label")).toBe("Kestrelmoor RFC 24, Brackenridge RFC 17");
		expect(text(r.one(".mh-status"))).toBe("Full time");
		expect(r.all(".mh-name").map((a) => a.getAttribute("href"))).toEqual(["/clubs/kestrelmoor", "/clubs/brackenridge"]);
		expect(r.one('a[href="/competitions/westmere-premiership"]').textContent).toBe("Westmere Premiership");
		expect(r.one(".mh-meta time").getAttribute("datetime")).toBe("2026-11-14T14:00:00.000Z");
		expect(r.all("h2")).toHaveLength(0);
	});

	it("home page: an h2 heading, kick-off time and a link to the match", async () => {
		const r = await render(MatchHero, { fixture: NEXT, clubs: CLUBS, timeZone: "UTC", variant: "home" });
		expect(text(r.one("h2#hero-heading"))).toBe("Next match: Brackenridge RFC v Kestrelmoor RFC");
		expect(r.all("h1")).toHaveLength(0);
		expect(r.one(".mh-score time").getAttribute("datetime")).toBe("2099-03-06T15:00:00.000Z");
		expect(r.one(".mh-score").hasAttribute("aria-label")).toBe(false);
		// Without JavaScript the countdown stays hidden; the date is shown above it.
		expect(r.one(".mh-count").hasAttribute("hidden")).toBe(true);
		expect(r.one(".mh-actions a").getAttribute("href")).toBe(`/matches/${NEXT.slug}`);
	});

	it("colours each side from the club's data, not from literal colours", async () => {
		const r = await render(MatchHero, { fixture: RESULT, clubs: CLUBS });
		expect(r.one(".mh-home").getAttribute("style")).toMatch(/^--team:#17603F;--team-ink:#[0-9A-F]{6}$/i);
		expect(literalColours(r)).toEqual([]);
	});
});

describe("MatchCard", () => {
	it("a result: both teams with scores, our outcome and a labelled link", async () => {
		const r = await render(MatchCard, { fixture: RESULT, clubs: CLUBS, homeClub: "kestrelmoor", competition: "Westmere Premiership" });
		const card = r.one("article.mc");
		expect(card.getAttribute("aria-label")).toBe("Kestrelmoor RFC v Brackenridge RFC");
		const teams = r.all(".mc-team").map((li) => [text(li.querySelector(".mc-name")), text(li.querySelector(".mc-score"))]);
		expect(teams).toEqual([
			["Kestrelmoor", "24"],
			["Brackenridge", "17"],
		]);
		expect(r.one(".mc-team.winner .mc-name").textContent).toBe("Kestrelmoor");
		expect(text(r.one(".mc-head"))).toContain("Won");
		expect(text(r.one(".mc-comp"))).toContain("Westmere Premiership");
		const link = r.one("a.mc-link");
		expect(link.getAttribute("href")).toBe(`/matches/${RESULT.slug}`);
		expect(text(link)).toBe("Match centre: Kestrelmoor RFC v Brackenridge RFC");
		// Crests are decorative next to the names.
		expect(r.all(".crest").every((c) => c.getAttribute("aria-hidden") === "true")).toBe(true);
		expect(literalColours(r)).toEqual([]);
	});

	it("an upcoming match: kick-off time instead of scores", async () => {
		const r = await render(MatchCard, { fixture: NEXT, clubs: CLUBS, timeZone: "UTC" });
		expect(r.all(".mc-score")).toHaveLength(0);
		expect(text(r.one(".mc-ko time"))).toBe("15:00");
		expect(text(r.one(".mc-ko-label"))).toBe("Kick-off");
		expect(r.one(".mc-ko time").getAttribute("datetime")).toBe("2099-03-06T15:00:00.000Z");
	});

	it("a postponed match carries a badge", async () => {
		const r = await render(MatchCard, { fixture: fixture("off", { match_status: "postponed" }), clubs: CLUBS });
		expect(text(r.one(".mc-head"))).toContain("Postponed");
	});
});

describe("MatchGrid empty state", () => {
	it("shows the page's message and no cards", async () => {
		const r = await render(MatchGrid, { fixtures: [], clubs: CLUBS, empty: "No fixtures scheduled." });
		expect(text(r.one("p.empty"))).toBe("No fixtures scheduled.");
		expect(r.all("article")).toHaveLength(0);
	});
});
