// jsonld.ts: schema.org structured data for clubs, teams and matches.
// Rendered with <JsonLd>, which escapes "<" so content cannot close the tag.

import type { Club, ClubMap, Fixture } from "./content";

type Json = Record<string, unknown>;

const EVENT_STATUS: Record<string, string> = {
	upcoming: "https://schema.org/EventScheduled",
	live: "https://schema.org/EventScheduled",
	ft: "https://schema.org/EventScheduled",
	postponed: "https://schema.org/EventPostponed",
	cancelled: "https://schema.org/EventCancelled",
	abandoned: "https://schema.org/EventCancelled",
};

export function sportsOrganization(club: Club, origin: URL, sport: string): Json {
	return {
		"@context": "https://schema.org",
		"@type": "SportsOrganization",
		"@id": new URL("/#club", origin).href,
		name: club.name,
		alternateName: club.shortName !== club.name ? club.shortName : undefined,
		url: new URL("/", origin).href,
		sport,
		location: club.ground ? { "@type": "Place", name: club.ground } : undefined,
	};
}

export function sportsTeam(input: {
	name: string;
	url: URL;
	sport: string;
	club: Club | null;
	origin: URL;
	coach?: string | null;
	athletes?: Array<{ name: string; position?: string | null }>;
	league?: string | null;
}): Json {
	return {
		"@context": "https://schema.org",
		"@type": "SportsTeam",
		name: input.name,
		url: input.url.href,
		sport: input.sport,
		parentOrganization: input.club
			? { "@type": "SportsOrganization", "@id": new URL("/#club", input.origin).href, name: input.club.name }
			: undefined,
		memberOf: input.league ? { "@type": "SportsOrganization", name: input.league } : undefined,
		coach: input.coach ? { "@type": "Person", name: input.coach } : undefined,
		athlete: input.athletes?.map((a) => ({ "@type": "Person", name: a.name, jobTitle: a.position ?? undefined })),
	};
}

export function sportsEvent(f: Fixture, clubs: ClubMap, origin: URL, sport: string, competitionName?: string | null): Json {
	const team = (slug: string): Json => ({ "@type": "SportsTeam", name: clubs.get(slug)?.name ?? slug });
	return {
		"@context": "https://schema.org",
		"@type": "SportsEvent",
		name: `${clubs.get(f.home)?.name ?? f.home} v ${clubs.get(f.away)?.name ?? f.away}`,
		url: new URL(`/matches/${f.slug}`, origin).href,
		startDate: f.date?.toISOString(),
		eventStatus: EVENT_STATUS[f.status],
		eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
		sport,
		location: f.venue ? { "@type": "Place", name: f.venue } : undefined,
		homeTeam: team(f.home),
		awayTeam: team(f.away),
		competitor: [team(f.home), team(f.away)],
		superEvent: competitionName ? { "@type": "SportsEvent", name: competitionName } : undefined,
	};
}

/** Serialise for a <script type="application/ld+json"> body. */
export function serialise(data: Json | Json[]): string {
	return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Human-readable sport name for a sport-pack id. */
export function sportName(packId: string | null | undefined): string {
	if (packId === "football") return "Football";
	if (packId === "rugby-sevens") return "Rugby sevens";
	return "Rugby union";
}
