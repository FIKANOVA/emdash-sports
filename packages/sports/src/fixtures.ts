// fixtures.ts: map a site's fixture entries to the core match model (M4).
//
// Field names inside a fixture entry are the plugin's documented contract
// (README, "Fixture fields"); only collection names come from settings.
// The mapping keeps 0.1.x behaviour for existing sites: a direct score wins,
// `home_tries`/`away_tries` become recorded try counts, and a team's id is
// the raw stored reference, so stored overrides keyed by that id still match.

import type { EventCounts, Match, MatchEvent, MatchStatus, Side, TeamRef } from "@matchsheet/core";
import type { ContentRow } from "./content";

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function toNum(value: unknown): number | null {
	if (value === null || value === undefined || value === "") return null;
	const n = Number(value);
	return Number.isFinite(n) ? n : null;
}

function toText(value: unknown): string | null {
	if (typeof value === "string") return value.trim() === "" ? null : value.trim();
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	return null;
}

export function toStatus(raw: unknown): MatchStatus {
	const s = String(raw ?? "").toLowerCase();
	if (s === "ft" || s === "completed" || s === "full-time" || s === "result") return "ft";
	if (s === "live" || s === "in-play") return "live";
	if (s === "cancelled" || s === "postponed" || s === "abandoned") return "cancelled";
	return "upcoming";
}

const norm = (value: string): string => value.trim().toLowerCase();

// -- Lookups for referenced entries (teams, competitions) -------------------

export interface LookupEntry {
	id: string;
	slug: string | null;
	name: string;
	logo: string | null;
	/** A competition's `sport` field, when it holds a sport-pack id. */
	sport: string | null;
}

/** Entries indexed by lower-cased id, slug and name. */
export type Lookup = Map<string, LookupEntry>;

function mediaUrl(value: unknown): string | null {
	if (typeof value === "string" && value !== "") return value;
	if (isRecord(value)) return toText(value.url) ?? toText(value.src) ?? null;
	return null;
}

export function buildLookup(rows: readonly ContentRow[]): Lookup {
	const lookup: Lookup = new Map();
	for (const row of rows) {
		const d = row.data;
		const name = toText(d.name) ?? toText(d.title) ?? toText(d.short_name) ?? row.slug ?? row.id;
		const entry: LookupEntry = { id: row.id, slug: row.slug, name, logo: mediaUrl(d.logo) ?? mediaUrl(d.crest), sport: toText(d.sport) };
		// Ids and slugs are exact identifiers; names only fill gaps.
		for (const key of [row.id, row.slug]) if (key) lookup.set(norm(key), entry);
		if (!lookup.has(norm(name))) lookup.set(norm(name), entry);
	}
	return lookup;
}

/** A competition or team reference as stored: a string, or an object with id/slug/name. */
function refKey(ref: unknown): string | null {
	if (typeof ref === "string") return toText(ref);
	if (isRecord(ref)) return toText(ref.id) ?? toText(ref.slug) ?? toText(ref.name);
	return null;
}

export function teamRef(ref: unknown, teams: Lookup): TeamRef | null {
	const key = refKey(ref);
	if (!key) return null;
	const entry = teams.get(norm(key));
	const r = isRecord(ref) ? ref : {};
	return {
		id: key,
		name: toText(r.name) ?? toText(r.title) ?? entry?.name ?? key,
		slug: toText(r.slug) ?? entry?.slug ?? null,
		logo: mediaUrl(r.logo) ?? entry?.logo ?? null,
	};
}

/** Canonical competition key: the competitions entry id when the value
 * names one (by id, slug or name), otherwise the lower-cased value. */
export function competitionCanon(competitions: Lookup): (value: string) => string {
	return (value: string) => {
		const entry = competitions.get(norm(value));
		return entry ? `entry:${entry.id}` : `text:${norm(value)}`;
	};
}

/** The `sport` field of a competition entry, if the competition is in the lookup. */
export function competitionSport(value: string, competitions: Lookup): string | null {
	return competitions.get(norm(value))?.sport ?? null;
}

export function competitionLabel(value: string, competitions: Lookup): string {
	return competitions.get(norm(value))?.name ?? value;
}

// -- Events -----------------------------------------------------------------

function parseEvents(raw: unknown): MatchEvent[] | null {
	let value = raw;
	if (typeof value === "string") {
		if (value.trim() === "") return null;
		try {
			value = JSON.parse(value);
		} catch {
			return null;
		}
	}
	if (!Array.isArray(value)) return null;
	const events: MatchEvent[] = [];
	for (const e of value) {
		if (!isRecord(e)) continue;
		const type = toText(e.type);
		const team = e.team === "home" || e.team === "away" ? (e.team as Side) : null;
		if (!type || !team) continue;
		events.push({
			type,
			team,
			playerRef: toText(e.playerRef),
			playerName: toText(e.playerName),
			minute: toNum(e.minute),
			period: toNum(e.period),
		});
	}
	return events;
}

function tries(raw: unknown): EventCounts | null {
	const n = toNum(raw);
	return n === null ? null : { try: n };
}

// -- Fixture -> Match -------------------------------------------------------

export interface FixtureInfo {
	match: Match;
	/** Competition value as stored, for labels. */
	competitionRaw: string;
	/** Legacy 0.1.x per-fixture points scheme id, if any. */
	pointsScheme: string | null;
	start: string | null;
	venue: string | null;
}

/**
 * Map one fixture entry. Returns null when it has no competition, which
 * 0.1.x also skipped. `canon` gives the match's `competition` field its
 * canonical key so slices compare reliably.
 */
export function toFixture(row: ContentRow, teams: Lookup, canon: (value: string) => string): FixtureInfo | null {
	const d = row.data;
	const competitionRaw = refKey(d.competition);
	if (!competitionRaw) return null;
	const home = toNum(d.home_score);
	const away = toNum(d.away_score);
	const events = parseEvents(d.events);
	return {
		match: {
			id: row.id,
			competition: canon(competitionRaw),
			season: toText(d.season),
			group: toText(d.group) ?? toText(d.pool),
			status: toStatus(d.match_status ?? d.status),
			home: teamRef(d.home_team, teams),
			away: teamRef(d.away_team, teams),
			events,
			score: home === null || away === null ? null : { home, away },
			counts: { home: tries(d.home_tries), away: tries(d.away_tries) },
		},
		competitionRaw,
		pointsScheme: toText(d.points_scheme),
		start: toText(d.date) ?? toText(d.kickoff),
		venue: toText(d.venue),
	};
}
