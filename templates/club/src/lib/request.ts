// request.ts: what pages share within one request, loaded at most once.
//
// Each loader is memoised on the request's Astro.locals object (a WeakMap
// keyed by it, so nothing outlives the request). The layout never queries:
// pages call loadSite() and pass the result to it.
//
// cachePage() is the last step of every public content page: it hands
// Astro the cache hints of everything the page read.

import type { CacheOptions } from "astro";
import { getMenuWithCacheHint, getSiteSettingsWithCacheHint, type CacheHint } from "emdash";

import { pageCacheOptions, type HintSource } from "./cache";
import { clubMap, competitionMap, homeClub, type Club, type ClubMap, type Competition, type CompetitionMap, type Entry } from "./content";
import { allClubs, allCompetitions, anyTeam, teamsOfClub } from "./queries";
import { loadStandings, type StandingsResult } from "./standings";
import { navLinks, pickMainCompetition, pickMainTeam, type NavLink } from "./view/site";

const memos = new WeakMap<object, Map<string, Promise<unknown>>>();

/**
 * Run `load` once per request and key; later calls in the same request get
 * the same promise. `locals` is Astro.locals.
 */
export function memo<T>(locals: object, key: string, load: () => Promise<T>): Promise<T> {
	let cache = memos.get(locals);
	if (!cache) {
		cache = new Map();
		memos.set(locals, cache);
	}
	const hit = cache.get(key);
	if (hit) return hit as Promise<T>;
	const promise = load();
	cache.set(key, promise);
	return promise;
}

/** What the layout and most pages need: settings, menu, clubs and our club. */
export interface SiteContext {
	title: string;
	tagline: string | null;
	timeZone: string;
	nav: NavLink[];
	clubs: ClubMap;
	home: Club | null;
	hints: CacheHint[];
}

export function loadSite(locals: object): Promise<SiteContext> {
	return memo(locals, "site", async () => {
		const [settings, menu, clubs] = await Promise.all([
			getSiteSettingsWithCacheHint(),
			getMenuWithCacheHint("primary"),
			memo(locals, "clubs", allClubs),
		]);
		const map = clubMap(clubs.entries);
		return {
			title: settings.data.title || "Club",
			tagline: settings.data.tagline ?? null,
			timeZone: settings.data.timezone || "UTC",
			nav: navLinks(menu.data),
			clubs: map,
			home: homeClub(map),
			hints: [settings.cacheHint, menu.cacheHint, ...clubs.hints],
		};
	});
}

export interface Competitions {
	competitions: CompetitionMap;
	hints: CacheHint[];
}

/** Every competition, for names on match cards and the tables page. */
export function loadCompetitions(locals: object): Promise<Competitions> {
	return memo(locals, "competitions", async () => {
		const found = await allCompetitions();
		return { competitions: competitionMap(found.entries), hints: found.hints };
	});
}

export interface MainCompetition {
	team: Entry | null;
	competition: Competition | null;
	hints: CacheHint[];
}

/** Our main team and the competition the home page and /table show. */
export function loadMainCompetition(locals: object): Promise<MainCompetition> {
	return memo(locals, "main-competition", async () => {
		const [site, { competitions, hints }] = await Promise.all([loadSite(locals), loadCompetitions(locals)]);
		const own = site.home ? await teamsOfClub(site.home.slug) : await anyTeam();
		// Only when our club has no teams of its own: any team will do.
		const any = site.home && own.entries.length === 0 ? await anyTeam() : null;
		const team = pickMainTeam(own.entries, any?.entries ?? []);
		return {
			team,
			competition: pickMainCompetition(competitions, team),
			hints: [...hints, ...own.hints, ...(any?.hints ?? [])],
		};
	});
}

/** One table from the Sports plugin, read once per request. */
export function loadTable(
	locals: object,
	origin: URL,
	query: { competition: string; season?: string | null; group?: string | null },
): Promise<StandingsResult> {
	const key = `table:${query.competition}:${query.season ?? ""}:${query.group ?? ""}`;
	return memo(locals, key, () => loadStandings(locals, origin, query));
}

/** A competition's tables: one per pool, or one for the whole competition. */
export interface CompetitionTables {
	hasPools: boolean;
	tables: Array<{ pool: string | null; result: StandingsResult }>;
}

export async function loadCompetitionTables(
	locals: object,
	origin: URL,
	competition: Competition,
	pools: readonly string[],
): Promise<CompetitionTables> {
	const tables = await Promise.all(
		(pools.length > 0 ? pools : [null]).map(async (pool) => ({
			pool,
			result: await loadTable(locals, origin, { competition: competition.slug, season: competition.season, group: pool }),
		})),
	);
	return { hasPools: pools.length > 1, tables };
}

/** The part of Astro.cache cachePage() uses. */
interface PageCache {
	readonly enabled: boolean;
	set(options: CacheOptions | false): void;
}

/**
 * Tell Astro how to cache this page: `site` (from loadSite, which every page
 * reads for the layout) plus every other read the page made, and `live` when
 * it shows a live match. Call it before returning a 404 rewrite too, so the
 * miss is purged when the entry is published. Does nothing where caching is
 * off (astro dev, or no cache provider).
 *
 * A site with no clubs yet has not been set up. Its empty pages get the short
 * lifetime, so visiting before setup does not hide the new content afterwards.
 */
export function cachePage(
	astro: { readonly cache?: PageCache },
	site: SiteContext,
	reads: readonly HintSource[] = [],
	options: { live?: boolean } = {},
): void {
	if (!astro.cache?.enabled) return;
	const live = options.live || site.clubs.size === 0;
	astro.cache.set(pageCacheOptions([site, ...reads], { live }));
}

/**
 * For the sign-up pages, whose forms and one-off links belong to one visitor:
 * never cache them anywhere, and never send their address (which can hold a
 * code) to another site. "same-origin" rather than "no-referrer", which would
 * also blank the Origin header postedForm() checks (reminders.ts).
 */
export function privatePage(astro: { readonly cache?: PageCache; readonly response: { readonly headers: Headers } }): void {
	if (astro.cache?.enabled) astro.cache.set(false);
	astro.response.headers.set("Cache-Control", "private, no-store");
	astro.response.headers.set("Referrer-Policy", "same-origin");
}
