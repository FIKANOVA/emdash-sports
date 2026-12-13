// queries.ts: every EmDash content read the site makes. Each one is filtered,
// ordered and limited in the database, and returns the entries with the cache
// hints EmDash gives back, so a page can pass them to Astro.cache.set().
//
// Pages call these (through request.ts for what every page needs), shape the
// results with lib/view/, and pass plain data to components. Nothing else in
// src/ imports getEmDashCollection or getEmDashEntry; tests/queries.test.ts
// checks that.

import { getEmDashCollection, getEmDashEntry, type CacheHint, type WhereValue } from "emdash";

import { byDate, COLLECTIONS, toFixture, type Entry, type Fixture } from "./content";

/** Entries from one or more reads, with every read's cache hint. */
export interface Found<T> {
	entries: T[];
	hints: CacheHint[];
	/** More entries matched than the limit allowed. */
	hasMore: boolean;
	/** Pass back as `cursor` for the next page (news only). */
	nextCursor: string | null;
}

/** One entry by slug, or null when there is none. */
export interface FoundOne<T> {
	entry: T | null;
	hints: CacheHint[];
}

/**
 * Every limit in one place. Small collections (clubs, competitions) are read
 * whole in one bounded query: a league has tens of clubs, not hundreds.
 */
export const LIMITS = {
	clubs: 200,
	competitions: 100,
	teams: 50,
	/** Fixtures or results pages, and a competition's matches in a list. */
	list: 100,
	/** One competition's season, for its tables, form and top scorers. */
	season: 500,
	/** One club's matches at home or away, for its club page. */
	club: 200,
	squad: 100,
	events: 50,
	news: 10,
} as const;

/**
 * Match statuses. The status field offers the first six; "completed",
 * "full-time" and "result" are older spellings toFixture() also reads as
 * full time, so the results queries ask for them too.
 *
 * EmDash's `where` has no "not equal", so "not finished" is the explicit
 * list of statuses that can still be played. A match with no status at all
 * (toFixture() shows it as upcoming) cannot be matched by a list and is left
 * out of upcoming lists.
 */
export const NOT_FINISHED = ["upcoming", "live", "postponed"] as const;
export const FINISHED = ["ft", "completed", "full-time", "result"] as const;

/** How long after kick-off a match still counts as upcoming (as isUpcoming()). */
export const UPCOMING_GRACE_MS = 3 * 3600_000;

type Where = Record<string, WhereValue>;
type Order = Record<string, "asc" | "desc">;

interface Read {
	where?: Where;
	orderBy?: Order;
	limit: number;
	cursor?: string;
}

/** One getEmDashCollection call. `limit` is required, so no read is unbounded. */
async function read(collection: string, { where, orderBy, limit, cursor }: Read): Promise<Found<Entry>> {
	const result = await getEmDashCollection(collection, {
		limit,
		...(where ? { where } : {}),
		...(orderBy ? { orderBy } : {}),
		...(cursor ? { cursor } : {}),
	});
	if (result.error) console.error(`[matchsheet] reading ${collection} failed:`, result.error);
	return {
		// Typed collections (emdash-env.d.ts) vary by site; pages read fields defensively.
		entries: result.entries as unknown as Entry[],
		hints: result.cacheHint ? [listHint(collection, result.cacheHint)] : [],
		hasMore: result.hasMore === true,
		nextCursor: result.nextCursor ?? null,
	};
}

/**
 * A list read is tagged with its collection only. EmDash also tags it with
 * every entry id it returned, but publishing purges the collection tag as
 * well as the id, so the ids add nothing on a list and would make the
 * Cache-Tag header grow with the league (Cloudflare caps it at 16 KB).
 * Single entries keep their id tag (entryBySlug).
 */
export function listHint(collection: string, hint: CacheHint): CacheHint {
	return { tags: [collection], ...(hint.lastModified ? { lastModified: hint.lastModified } : {}) };
}

/** A whole small collection in one bounded read; says so if it was cut short. */
async function readSmall(collection: string, limit: number, where?: Where): Promise<Found<Entry>> {
	const found = await read(collection, { limit, ...(where ? { where } : {}) });
	if (found.hasMore) console.warn(`[matchsheet] ${collection}: more than ${limit} entries; only the first ${limit} are used.`);
	return found;
}

function fixtures(found: Found<Entry>): Found<Fixture> {
	return { ...found, entries: found.entries.map(toFixture) };
}

// -- Single entries --------------------------------------------------------------

export async function entryBySlug(collection: string, slug: string): Promise<FoundOne<Entry>> {
	const { entry, error, cacheHint } = await getEmDashEntry(collection, slug);
	if (error) console.error(`[matchsheet] reading ${collection}/${slug} failed:`, error);
	return { entry: (entry as Entry | null) ?? null, hints: cacheHint ? [cacheHint] : [] };
}

// -- Small collections -----------------------------------------------------------

/**
 * Every club. The club collection is small (a league and its opponents) and
 * nearly every page names clubs, so it is read once per request, whole, in
 * one bounded query (see request.ts).
 */
export function allClubs(): Promise<Found<Entry>> {
	return readSmall(COLLECTIONS.clubs, LIMITS.clubs);
}

/** Every competition: a club enters a handful. Read once per request. */
export function allCompetitions(): Promise<Found<Entry>> {
	return readSmall(COLLECTIONS.competitions, LIMITS.competitions);
}

/** Our club's own teams (senior, women, academy). */
export function teamsOfClub(club: string): Promise<Found<Entry>> {
	return readSmall(COLLECTIONS.teams, LIMITS.teams, { club });
}

/** Any one team, for a site whose teams name no club. */
export function anyTeam(): Promise<Found<Entry>> {
	return read(COLLECTIONS.teams, { limit: 1 });
}

// -- Fixtures --------------------------------------------------------------------

/** Which fixtures: one competition (and season or pool), one team, or one club's side. */
export interface FixtureScope {
	competition?: string;
	season?: string | null;
	pool?: string | null;
	team?: string;
	homeTeam?: string;
	awayTeam?: string;
}

function scopeWhere(scope: FixtureScope): Where {
	const where: Where = {};
	if (scope.competition) where.competition = scope.competition;
	if (scope.season) where.season = scope.season;
	if (scope.pool) where.pool = scope.pool;
	if (scope.team) where.team = scope.team;
	if (scope.homeTeam) where.home_team = scope.homeTeam;
	if (scope.awayTeam) where.away_team = scope.awayTeam;
	return where;
}

/**
 * Matches still to be played: not finished, kicking off no more than three
 * hours ago, soonest first.
 */
export async function upcomingFixtures(scope: FixtureScope, limit: number, now: Date = new Date()): Promise<Found<Fixture>> {
	const since = new Date(now.getTime() - UPCOMING_GRACE_MS).toISOString();
	return fixtures(
		await read(COLLECTIONS.fixtures, {
			where: { ...scopeWhere(scope), match_status: [...NOT_FINISHED], date: { gte: since } },
			orderBy: { date: "asc" },
			limit,
		}),
	);
}

/** Finished matches, newest first. */
export async function latestResults(scope: FixtureScope, limit: number): Promise<Found<Fixture>> {
	return fixtures(
		await read(COLLECTIONS.fixtures, {
			where: { ...scopeWhere(scope), match_status: [...FINISHED] },
			orderBy: { date: "desc" },
			limit,
		}),
	);
}

/**
 * Every match of one competition (optionally one season or pool), earliest
 * first: what its tables, form guides and top scorers are worked out from.
 */
export async function competitionFixtures(
	competition: string,
	options: { season?: string | null; pool?: string | null } = {},
	limit: number = LIMITS.season,
): Promise<Found<Fixture>> {
	return fixtures(
		await read(COLLECTIONS.fixtures, {
			where: scopeWhere({ competition, season: options.season ?? null, pool: options.pool ?? null }),
			orderBy: { date: "asc" },
			limit,
		}),
	);
}

/**
 * Two reads of the same shape merged into one list without repeats: cut to
 * `limit` in the order both were read (so a cut keeps what each read put
 * first), then returned in `order`.
 */
export function mergeFound(
	a: Found<Fixture>,
	b: Found<Fixture>,
	readOrder: "asc" | "desc",
	limit: number,
	order: "asc" | "desc" = readOrder,
): Found<Fixture> {
	const seen = new Set<string>();
	const all = [...a.entries, ...b.entries].filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)));
	all.sort(byDate);
	if (readOrder === "desc") all.reverse();
	const kept = all.slice(0, limit);
	if (order !== readOrder) kept.reverse();
	return {
		entries: kept,
		hints: [...a.hints, ...b.hints],
		hasMore: a.hasMore || b.hasMore || all.length > limit,
		nextCursor: null,
	};
}

/**
 * One club's matches: two reads (at home, away), merged. EmDash's `where`
 * has no "or", so "home or away" is two queries.
 */
export async function clubFixtures(
	club: string,
	which: "upcoming" | "results" | "all",
	limit: number,
	now: Date = new Date(),
): Promise<Found<Fixture>> {
	const load = (side: FixtureScope) =>
		which === "upcoming"
			? upcomingFixtures(side, limit, now)
			: which === "results"
				? latestResults(side, limit)
				: allFixtures(side, limit);
	const [home, away] = await Promise.all([load({ homeTeam: club }), load({ awayTeam: club })]);
	// Upcoming reads run soonest first; results and "all" newest first. Every
	// list comes back earliest first except results, which stay newest first.
	return which === "upcoming"
		? mergeFound(home, away, "asc", limit)
		: mergeFound(home, away, "desc", limit, which === "results" ? "desc" : "asc");
}

/** Matches in a scope whatever their status, newest first (so a cut keeps the latest). */
async function allFixtures(scope: FixtureScope, limit: number): Promise<Found<Fixture>> {
	return fixtures(await read(COLLECTIONS.fixtures, { where: scopeWhere(scope), orderBy: { date: "desc" }, limit }));
}

// -- Players ---------------------------------------------------------------------

/** One team's squad, by squad number. */
export function teamPlayers(team: string, limit: number = LIMITS.squad): Promise<Found<Entry>> {
	// Ties keep the newest entry first, as the collection's default order does.
	return read(COLLECTIONS.players, { where: { team }, orderBy: { squad_number: "asc", created_at: "desc" }, limit });
}

/** The players named in a match's events: only those names are read. */
export async function playersNamed(names: readonly string[]): Promise<Found<Entry>> {
	const unique = [...new Set(names.filter((n) => n.trim() !== ""))];
	if (unique.length === 0) return { entries: [], hints: [], hasMore: false, nextCursor: null };
	return read(COLLECTIONS.players, { where: { name: unique }, limit: Math.min(unique.length * 2, LIMITS.squad) });
}

// -- News and events -------------------------------------------------------------

/** Newest stories first; pass `cursor` (from `nextCursor`) for older ones. */
export function latestNews(limit: number, cursor?: string): Promise<Found<Entry>> {
	return read(COLLECTIONS.news, { orderBy: { published_at: "desc" }, limit, ...(cursor ? { cursor } : {}) });
}

/** Events from yesterday on, soonest first. */
export function upcomingEvents(limit: number = LIMITS.events, now: Date = new Date()): Promise<Found<Entry>> {
	const since = new Date(now.getTime() - 86_400_000).toISOString();
	return read(COLLECTIONS.events, { where: { event_date: { gte: since } }, orderBy: { event_date: "asc" }, limit });
}
