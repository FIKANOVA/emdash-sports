// Small builders for unit tests: entries, clubs and fixtures as the content
// helpers produce them. Fictional names only.

import { toClub, toFixture, type ClubMap, type Entry, type Fixture } from "../src/lib/content";

export function entry(slug: string, data: Record<string, unknown>): Entry {
	return { id: slug, data: { slug, ...data }, edit: {} as Entry["edit"] };
}

export function clubs(...list: Array<[slug: string, name: string, extra?: Record<string, unknown>]>): ClubMap {
	return new Map(list.map(([slug, name, extra]) => [slug, toClub(entry(slug, { name, ...extra }))]));
}

/** A fixture; `date` is an ISO string or null. */
export function fixture(slug: string, data: Record<string, unknown> = {}): Fixture {
	return toFixture(
		entry(slug, {
			home_team: "kestrelmoor",
			away_team: "brackenridge",
			competition: "westmere-premiership",
			season: "2026-27",
			match_status: "upcoming",
			date: "2026-12-20T13:00:00.000Z",
			...data,
		}),
	);
}

export const CLUBS = clubs(
	["kestrelmoor", "Kestrelmoor RFC", { short_name: "Kestrelmoor", is_home_club: true, primary_colour: "#17603f", secondary_colour: "#ffffff", kit: "hoops" }],
	["brackenridge", "Brackenridge RFC", { short_name: "Brackenridge", primary_colour: "#ffd400" }],
	["millhaven", "Millhaven"],
);
