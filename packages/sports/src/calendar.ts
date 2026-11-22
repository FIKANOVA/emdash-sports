// calendar.ts: fixtures as ICS calendar data, built on the pure ics.ts.

import { inSlice } from "@matchsheet/core";
import { competitionLabel, type FixtureInfo, type Lookup } from "./fixtures";
import { buildIcsFeed, buildIcsSingleEvent, type IcsEvent } from "./ics";
import type { SiteData, SliceQuery } from "./tables";

export interface IcsPayload {
	ics: string;
	filename: string;
}

function validStart(value: string | null): value is string {
	return value !== null && !Number.isNaN(new Date(value).getTime());
}

function toEvent(f: FixtureInfo, competitionName: string | null): IcsEvent | null {
	if (!validStart(f.start)) return null;
	const home = f.match.home?.name ?? "TBC";
	const away = f.match.away?.name ?? "TBC";
	return {
		id: f.match.id,
		title: `${home} v ${away}${competitionName ? ` — ${competitionName}` : ""}`,
		start: f.start,
		location: f.venue,
		url: null,
	};
}

export function safeFilename(name: string): string {
	const base = name.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") || "fixtures";
	return `${base.slice(0, 80)}.ics`;
}

/** Feed for every dated fixture in a competition slice. */
export function competitionFeed(site: SiteData, query: SliceQuery): IcsPayload {
	const key = site.canon(query.competition);
	const slice = {
		competition: key,
		...(query.season !== null ? { season: query.season } : {}),
		...(query.group !== null ? { group: query.group } : {}),
	};
	const name = competitionLabel(query.competition, site.competitions);
	const events = site.fixtures
		.filter((f) => inSlice(f.match, slice))
		.map((f) => toEvent(f, name))
		.filter((e): e is IcsEvent => e !== null)
		.sort((a, b) => a.start.localeCompare(b.start));
	const title = query.season ? `${name} ${query.season}` : name;
	const ics = buildIcsFeed(events, {
		calName: title,
		calDesc: `Fixtures for ${name}${query.season ? ` (${query.season})` : ""}`,
	});
	return { ics, filename: safeFilename(title) };
}

/** One fixture as a downloadable .ics, or null when it is undated. */
export function fixtureEvent(fixture: FixtureInfo, competitions: Lookup): IcsPayload | null {
	const event = toEvent(fixture, competitionLabel(fixture.competitionRaw, competitions));
	if (!event) return null;
	const home = fixture.match.home?.name ?? "TBC";
	const away = fixture.match.away?.name ?? "TBC";
	return { ics: buildIcsSingleEvent(event), filename: safeFilename(`${home}-v-${away}`) };
}
