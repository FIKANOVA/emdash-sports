// view/site.ts: menu, page title, main team and competition, competition names.

import { describe, expect, it } from "vitest";

import { competitionMap } from "../src/lib/content";
import {
	competitionName,
	competitionNames,
	competitionSport,
	FALLBACK_NAV,
	navItems,
	navLinks,
	pageTitle,
	pickMainCompetition,
	pickMainTeam,
} from "../src/lib/view/site";
import { entry } from "./fakes";

const COMPETITIONS = competitionMap([
	entry("westmere-premiership", { name: "Westmere Premiership", sport: "rugby-union-15s" }),
	entry("westmere-sevens", { name: "Westmere Sevens", sport: "rugby-sevens" }),
]);

describe("navLinks and navItems", () => {
	it("uses the menu's items", () => {
		const menu = { items: [{ label: "Home", url: "/", id: "1", children: [] }] };
		expect(navLinks(menu)).toEqual([{ label: "Home", url: "/" }]);
	});

	it("falls back when there is no menu or it is empty", () => {
		expect(navLinks(null)).toEqual(FALLBACK_NAV);
		expect(navLinks({ items: [] })).toEqual(FALLBACK_NAV);
	});

	it("adds an icon and marks the current page", () => {
		const items = navItems(FALLBACK_NAV, "/results");
		expect(items.find((i) => i.url === "/results")).toMatchObject({ icon: "results", current: true });
		expect(items.filter((i) => i.current)).toHaveLength(1);
	});
});

describe("pageTitle", () => {
	it("names the page and the site, or just the site on the home page", () => {
		expect(pageTitle("Fixtures", "Kestrelmoor RFC")).toBe("Fixtures | Kestrelmoor RFC");
		expect(pageTitle("Kestrelmoor RFC", "Kestrelmoor RFC")).toBe("Kestrelmoor RFC");
	});
});

describe("pickMainTeam", () => {
	const academy = entry("academy", { level: "academy" });
	const senior = entry("senior", { level: "senior" });

	it("prefers the senior side, then our first team, then any team", () => {
		expect(pickMainTeam([academy, senior])).toBe(senior);
		expect(pickMainTeam([academy])).toBe(academy);
		expect(pickMainTeam([], [senior])).toBe(senior);
		expect(pickMainTeam([])).toBeNull();
	});
});

describe("pickMainCompetition", () => {
	it("takes the main team's competition, else the first", () => {
		expect(pickMainCompetition(COMPETITIONS, entry("t", { competition: "westmere-sevens" }))?.slug).toBe("westmere-sevens");
		expect(pickMainCompetition(COMPETITIONS, entry("t", { competition: "unknown" }))?.slug).toBe("westmere-premiership");
		expect(pickMainCompetition(COMPETITIONS, null)?.slug).toBe("westmere-premiership");
		expect(pickMainCompetition(new Map(), null)).toBeNull();
	});
});

describe("competition names and sports", () => {
	it("names a competition, or falls back to its slug", () => {
		expect(competitionName(COMPETITIONS, "westmere-sevens")).toBe("Westmere Sevens");
		expect(competitionName(COMPETITIONS, "cup")).toBe("cup");
		expect(competitionName(COMPETITIONS, null)).toBeNull();
	});

	it("gives a known competition's sport", () => {
		expect(competitionSport(COMPETITIONS, "westmere-sevens")).toBe("rugby-sevens");
		expect(competitionSport(COMPETITIONS, "cup")).toBeNull();
		expect(competitionSport(COMPETITIONS, null)).toBeNull();
	});

	it("maps slugs to names", () => {
		expect(competitionNames(COMPETITIONS).get("westmere-premiership")).toBe("Westmere Premiership");
	});
});
