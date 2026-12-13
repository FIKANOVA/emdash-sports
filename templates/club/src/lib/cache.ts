// cache.ts: how long public pages stay in Cloudflare's cache, and how a
// page's EmDash cache hints become one Astro.cache.set() call.
//
// No imports beyond types: club-config.mjs reads ROUTE_RULES from here when
// Astro loads its configuration, and the unit tests read it directly.
//
// Publishing in EmDash purges the tags of what changed (the collection and
// the entry's id), so a page tagged with everything it read is refreshed as
// soon as an editor publishes. The lifetimes below are only the upper bound
// for changes EmDash cannot see, such as the clock moving a match from
// "upcoming" to "result" or a table override in the Sports plugin.

import type { CacheOptions } from "astro";
import type { CacheHint } from "emdash";

type Lifetime = Required<Pick<CacheOptions, "maxAge" | "swr">>;

/**
 * Every public page: fresh for 5 minutes, then served stale for up to a day
 * while one request renders it again in the background.
 */
export const PAGE_LIFETIME: Lifetime = { maxAge: 300, swr: 86_400 };

/**
 * A page showing a live match: scores change by the minute. The short
 * stale window means a visitor sees a score at most about 30 seconds old.
 */
export const LIVE_LIFETIME: Lifetime = { maxAge: 15, swr: 15 };

/**
 * One rule per public route, written out so a new page has to be added here
 * on purpose (tests/cache.test.ts checks every page has one). There is no
 * root `/[...slug]` rule: it would also match the admin at /_emdash.
 * Pages set their own lifetime and tags through cachePage() (request.ts);
 * these rules are the same lifetime, applied by path.
 *
 * Nothing under /_emdash/ matches a rule, so the admin and the API
 * (including the Sports plugin's calendar feeds) are never cached. Rules
 * match by path alone, so "/[slug]" also covers EmDash's /robots.txt and
 * /sitemap.xml: they are cached at the edge for the same lifetime, tagged
 * only with their path.
 */
export const ROUTE_RULES = {
	"/": PAGE_LIFETIME,
	"/fixtures": PAGE_LIFETIME,
	"/results": PAGE_LIFETIME,
	"/table": PAGE_LIFETIME,
	"/calendar": PAGE_LIFETIME,
	"/matches/[slug]": PAGE_LIFETIME,
	"/clubs/[slug]": PAGE_LIFETIME,
	"/competitions/[slug]": PAGE_LIFETIME,
	"/teams/[slug]": PAGE_LIFETIME,
	"/players/[slug]": PAGE_LIFETIME,
	"/news": PAGE_LIFETIME,
	"/news/[slug]": PAGE_LIFETIME,
	"/events": PAGE_LIFETIME,
	"/events/[slug]": PAGE_LIFETIME,
	"/[slug]": PAGE_LIFETIME,
} as const satisfies Record<string, Lifetime>;

/** Anything that carries cache hints: a query result, the site context, or a bare hint. */
export type HintSource = CacheHint | { readonly hints: readonly CacheHint[] };

/**
 * One hint for everything a page read: every tag once, in first-seen order,
 * and the newest lastModified. EmDash merges hints the same way internally
 * but does not export its helper (1.7.1).
 */
export function mergeHints(sources: readonly HintSource[]): CacheHint {
	const tags = new Set<string>();
	let lastModified: Date | undefined;
	for (const source of sources) {
		const hints = "hints" in source ? source.hints : [source];
		for (const hint of hints) {
			for (const tag of hint.tags ?? []) tags.add(tag);
			if (hint.lastModified && (!lastModified || hint.lastModified > lastModified)) lastModified = hint.lastModified;
		}
	}
	return {
		...(tags.size > 0 ? { tags: [...tags] } : {}),
		...(lastModified ? { lastModified } : {}),
	};
}

/** What a page passes to Astro.cache.set(): its lifetime and every tag it read. */
export function pageCacheOptions(sources: readonly HintSource[], { live = false }: { live?: boolean } = {}): CacheOptions {
	return { ...(live ? LIVE_LIFETIME : PAGE_LIFETIME), ...mergeHints(sources) };
}

/** Whether any match a page shows is being played now (so it needs LIVE_LIFETIME). */
export function anyLive(matches: Iterable<{ readonly status: string } | null | undefined>): boolean {
	for (const match of matches) if (match?.status === "live") return true;
	return false;
}
