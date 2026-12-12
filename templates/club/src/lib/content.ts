// content.ts: the club collections' names, and typed views of their entries.
//
// Collection names match the MatchSheet plugins' settings defaults. If you
// rename a collection, change it here and in the plugins' settings.

import { getEmDashCollection, getEmDashEntry, type ContentEntry } from "emdash";

export const COLLECTIONS = {
	clubs: "clubs",
	teams: "teams",
	competitions: "competitions",
	fixtures: "fixtures_results",
	players: "players",
	news: "news",
	events: "events",
	pages: "pages",
} as const;

type Data = Record<string, unknown>;
export type Entry = ContentEntry<Data>;

// -- Field readers -----------------------------------------------------------

export function text(value: unknown): string | null {
	if (typeof value === "string") return value.trim() === "" ? null : value.trim();
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	return null;
}

export function num(value: unknown): number | null {
	if (value === null || value === undefined || value === "") return null;
	const n = Number(value);
	return Number.isFinite(n) ? n : null;
}

/** The stored database id. `entry.id` is the route id, normally the slug. */
export function dbId(entry: Entry): string {
	return text(entry.data.id) ?? entry.id;
}

export function slugOf(entry: Entry): string {
	return text(entry.data.slug) ?? entry.id;
}

// -- Listing -----------------------------------------------------------------

const PAGE = 100;
const MAX_PAGES = 20;

/** Every published entry of a collection, following cursors (bounded). */
export async function listAll(collection: string, orderBy?: Record<string, "asc" | "desc">): Promise<Entry[]> {
	const entries: Entry[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < MAX_PAGES; page++) {
		const result = await getEmDashCollection(collection, {
			limit: PAGE,
			...(cursor ? { cursor } : {}),
			...(orderBy ? { orderBy } : {}),
		});
		if (result.error) {
			console.error(`[matchsheet] reading ${collection} failed:`, result.error);
			break;
		}
		entries.push(...(result.entries as Entry[]));
		if (!result.hasMore || !result.nextCursor) break;
		cursor = result.nextCursor;
	}
	return entries;
}

export async function getEntry(collection: string, slug: string): Promise<Entry | null> {
	const { entry, error } = await getEmDashEntry(collection, slug);
	if (error) console.error(`[matchsheet] reading ${collection}/${slug} failed:`, error);
	return (entry as Entry | null) ?? null;
}

// -- Clubs -------------------------------------------------------------------

export interface Club {
	slug: string;
	name: string;
	shortName: string;
	ground: string | null;
	isHome: boolean;
	crest: unknown;
	/** Validated #rrggbb colours and kit pattern; see lib/kit.ts. */
	primary: string | null;
	secondary: string | null;
	kit: string | null;
	entry: Entry;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** A #rrggbb colour, or null. Values go into style attributes, so nothing else passes. */
export function hexColour(value: unknown): string | null {
	const t = text(value);
	return t && HEX.test(t) ? t.toUpperCase() : null;
}

export function toClub(entry: Entry): Club {
	const d = entry.data;
	const name = text(d.name) ?? slugOf(entry);
	return {
		slug: slugOf(entry),
		name,
		shortName: text(d.short_name) ?? name,
		ground: text(d.home_ground),
		isHome: d.is_home_club === true || d.is_home_club === 1,
		crest: d.crest ?? null,
		primary: hexColour(d.primary_colour),
		secondary: hexColour(d.secondary_colour),
		kit: text(d.kit),
		entry,
	};
}

export type ClubMap = Map<string, Club>;

export async function loadClubs(): Promise<ClubMap> {
	const map: ClubMap = new Map();
	for (const entry of await listAll(COLLECTIONS.clubs)) {
		const club = toClub(entry);
		map.set(club.slug, club);
	}
	return map;
}

/** Clubs by slug. */
export function clubMap(entries: readonly Entry[]): ClubMap {
	const map: ClubMap = new Map();
	for (const entry of entries) {
		const club = toClub(entry);
		map.set(club.slug, club);
	}
	return map;
}

/** The club marked "This is our club", or the first club. */
export function homeClub(clubs: ClubMap): Club | null {
	for (const club of clubs.values()) if (club.isHome) return club;
	return clubs.values().next().value ?? null;
}

// -- Competitions ------------------------------------------------------------

export interface Competition {
	slug: string;
	name: string;
	season: string | null;
	/** Sport-pack id, for display and as a fallback for the plugin settings. */
	sport: string | null;
	/** The raw "zones" field; see zones.ts. */
	zones: string | null;
	entry: Entry;
}

export type CompetitionMap = Map<string, Competition>;

export function toCompetition(entry: Entry): Competition {
	const d = entry.data;
	return {
		slug: slugOf(entry),
		name: text(d.name) ?? slugOf(entry),
		season: text(d.season),
		sport: text(d.sport),
		zones: text(d.zones),
		entry,
	};
}

/** Competitions by slug, in the order given. */
export function competitionMap(entries: readonly Entry[]): CompetitionMap {
	const map: CompetitionMap = new Map();
	for (const entry of entries) {
		const competition = toCompetition(entry);
		map.set(competition.slug, competition);
	}
	return map;
}

// -- Fixtures ----------------------------------------------------------------

export type MatchStatus = "upcoming" | "live" | "ft" | "postponed" | "cancelled" | "abandoned";

export interface MatchEvent {
	type: string;
	team: "home" | "away";
	minute: number | null;
	period: number | null;
	playerName: string | null;
}

export interface Fixture {
	id: string;
	slug: string;
	title: string;
	date: Date | null;
	competition: string | null;
	season: string | null;
	round: string | null;
	team: string | null;
	home: string;
	away: string;
	venue: string | null;
	/** Pool or group within a tournament. */
	pool: string | null;
	status: MatchStatus;
	homeScore: number | null;
	awayScore: number | null;
	events: MatchEvent[];
	entry: Entry;
}

function toStatus(raw: unknown): MatchStatus {
	const s = String(raw ?? "").toLowerCase();
	if (s === "ft" || s === "completed" || s === "full-time" || s === "result") return "ft";
	if (s === "live" || s === "postponed" || s === "cancelled" || s === "abandoned") return s;
	return "upcoming";
}

function toEvents(raw: unknown): MatchEvent[] {
	let value = raw;
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return [];
		}
	}
	if (!Array.isArray(value)) return [];
	const events: MatchEvent[] = [];
	for (const e of value) {
		if (typeof e !== "object" || e === null) continue;
		const r = e as Data;
		const type = text(r.type);
		if (!type || (r.team !== "home" && r.team !== "away")) continue;
		events.push({ type, team: r.team, minute: num(r.minute), period: num(r.period), playerName: text(r.playerName) });
	}
	return events.sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0));
}

export function toFixture(entry: Entry): Fixture {
	const d = entry.data;
	const iso = text(d.date) ?? text(d.kickoff);
	const date = iso ? new Date(iso) : null;
	return {
		id: dbId(entry),
		slug: slugOf(entry),
		title: text(d.title) ?? slugOf(entry),
		date: date && !Number.isNaN(date.getTime()) ? date : null,
		competition: text(d.competition),
		season: text(d.season),
		round: text(d.round),
		team: text(d.team),
		home: text(d.home_team) ?? "",
		away: text(d.away_team) ?? "",
		venue: text(d.venue),
		pool: text(d.pool) ?? text(d.group),
		status: toStatus(d.match_status ?? d.status),
		homeScore: num(d.home_score),
		awayScore: num(d.away_score),
		events: toEvents(d.events),
		entry,
	};
}

export async function loadFixtures(): Promise<Fixture[]> {
	const fixtures = (await listAll(COLLECTIONS.fixtures)).map(toFixture);
	return fixtures.sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0));
}

/** Earliest first; undated matches count as the earliest, as before. */
export function byDate(a: Fixture, b: Fixture): number {
	return (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0);
}

export function isResult(f: Fixture): boolean {
	return f.status === "ft";
}

export function isUpcoming(f: Fixture, now: Date = new Date()): boolean {
	if (f.status === "ft" || f.status === "cancelled" || f.status === "abandoned") return false;
	return f.status === "live" || f.status === "postponed" || !f.date || f.date.getTime() >= now.getTime() - 3 * 3600_000;
}

/** Fixtures that involve one of the home club's teams, or the club itself. */
export function involvesClub(f: Fixture, clubSlug: string | null): boolean {
	if (!clubSlug) return true;
	return f.home === clubSlug || f.away === clubSlug || f.team !== null;
}

export function clubName(clubs: ClubMap, slug: string, short = false): string {
	const club = clubs.get(slug);
	if (!club) return slug;
	return short ? club.shortName : club.name;
}
