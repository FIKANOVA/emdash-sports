// view/site.ts: what every page shows about the site itself: the menu, our
// main team and the competition its table comes from, competition names.
// Pure functions: no Astro, no EmDash calls.

import { text, type Competition, type CompetitionMap, type Entry } from "../content";
import type { IconName } from "../icons";
import { isCurrentPath, navIcon } from "../nav";

export interface NavLink {
	label: string;
	url: string;
}

export interface NavItem extends NavLink {
	icon: IconName;
	current: boolean;
}

/** The menu when the site has none called "primary". */
export const FALLBACK_NAV: readonly NavLink[] = [
	{ label: "Fixtures", url: "/fixtures" },
	{ label: "Results", url: "/results" },
	{ label: "Table", url: "/table" },
	{ label: "News", url: "/news" },
	{ label: "Calendar", url: "/calendar" },
];

/** The menu's links, or the fallback when it is missing or empty. */
export function navLinks(menu: { items: ReadonlyArray<{ label: string; url: string }> } | null | undefined): NavLink[] {
	return menu && menu.items.length > 0 ? menu.items.map((i) => ({ label: i.label, url: i.url })) : [...FALLBACK_NAV];
}

/** Each link with its icon, and whether it is the page at `path`. */
export function navItems(links: readonly NavLink[], path: string): NavItem[] {
	return links.map((item) => ({ ...item, icon: navIcon(item.url), current: isCurrentPath(item.url, path) }));
}

/** "Fixtures | Club", or just the club's name on the home page. */
export function pageTitle(title: string, siteName: string): string {
	return title === siteName ? siteName : `${title} | ${siteName}`;
}

/**
 * Our main team: the senior side among our teams, else our first team, else
 * any team at all.
 */
export function pickMainTeam(ownTeams: readonly Entry[], anyTeams: readonly Entry[] = []): Entry | null {
	return ownTeams.find((t) => text(t.data.level) === "senior") ?? ownTeams[0] ?? anyTeams[0] ?? null;
}

/** The competition our main team plays in, else the first competition. */
export function pickMainCompetition(competitions: CompetitionMap, mainTeam: Entry | null): Competition | null {
	const slug = mainTeam ? text(mainTeam.data.competition) : null;
	return (slug ? competitions.get(slug) : undefined) ?? competitions.values().next().value ?? null;
}

/** A competition's name, its slug when it is unknown, or null without a slug. */
export function competitionName(competitions: CompetitionMap, slug: string | null): string | null {
	if (!slug) return null;
	return competitions.get(slug)?.name ?? slug;
}

/** A competition's sport-pack id, when the competition is known. */
export function competitionSport(competitions: CompetitionMap, slug: string | null): string | null {
	return slug ? (competitions.get(slug)?.sport ?? null) : null;
}

/** Names by slug, for match cards that name their competition. */
export function competitionNames(competitions: CompetitionMap): Map<string, string> {
	return new Map([...competitions.values()].map((c) => [c.slug, c.name]));
}
