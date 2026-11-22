// site.ts: what most pages need: settings, clubs, our club, our main team
// and the competition its table comes from.

import { getSiteSettings } from "emdash";
import { COLLECTIONS, homeClub, listAll, loadClubs, slugOf, text, type Club, type ClubMap, type Entry } from "./content";

export interface SiteContext {
	title: string;
	tagline: string | null;
	timeZone: string;
	clubs: ClubMap;
	home: Club | null;
	teams: Entry[];
	mainTeam: Entry | null;
	competitions: Entry[];
	/** The competition the home page and /table show. */
	mainCompetition: Entry | null;
}

export async function loadSiteContext(): Promise<SiteContext> {
	const [settings, clubs, teams, competitions] = await Promise.all([
		getSiteSettings(),
		loadClubs(),
		listAll(COLLECTIONS.teams),
		listAll(COLLECTIONS.competitions),
	]);
	const home = homeClub(clubs);
	const ownTeams = home ? teams.filter((t) => text(t.data.club) === home.slug) : teams;
	const mainTeam = ownTeams.find((t) => text(t.data.level) === "senior") ?? ownTeams[0] ?? teams[0] ?? null;
	const mainCompetitionSlug = mainTeam ? text(mainTeam.data.competition) : null;
	const mainCompetition =
		competitions.find((c) => slugOf(c) === mainCompetitionSlug) ?? competitions[0] ?? null;
	return {
		title: settings.title || "Club",
		tagline: settings.tagline ?? null,
		timeZone: settings.timezone || "UTC",
		clubs,
		home,
		teams,
		mainTeam,
		competitions,
		mainCompetition,
	};
}

export function competitionName(ctx: SiteContext, slug: string | null): string | null {
	if (!slug) return null;
	const entry = ctx.competitions.find((c) => slugOf(c) === slug);
	return entry ? (text(entry.data.name) ?? slug) : slug;
}

export function competitionSport(ctx: SiteContext, slug: string | null): string | null {
	const entry = ctx.competitions.find((c) => slugOf(c) === slug);
	return entry ? text(entry.data.sport) : null;
}
