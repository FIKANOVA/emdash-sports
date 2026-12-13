// view/fixtures.ts: lists of matches as pages show them: grouped by
// competition or by day, the home page's featured match, a club's summary.
// Pure functions: no Astro, no EmDash calls.

import { isResult, isUpcoming, type Fixture } from "../content";
import { formatLongDayHeading } from "../format";
import { competitionName } from "./site";
import type { CompetitionMap } from "../content";

export interface CompetitionGroup {
	/** The competition's slug, or "" for matches without one. */
	slug: string;
	/** Heading id: `comp-<slug>`, or `comp-other`. */
	id: string;
	name: string;
	href: string | null;
	season: string | null;
	fixtures: Fixture[];
}

/** One group per competition, in the order the competitions first appear. */
export function byCompetition(fixtures: readonly Fixture[], competitions: CompetitionMap): CompetitionGroup[] {
	const groups = new Map<string, Fixture[]>();
	for (const f of fixtures) {
		const key = f.competition ?? "";
		groups.set(key, [...(groups.get(key) ?? []), f]);
	}
	return [...groups].map(([slug, items]) => ({
		slug,
		id: `comp-${slug || "other"}`,
		name: slug ? (competitionName(competitions, slug) ?? slug) : "Other matches",
		href: slug ? `/competitions/${slug}` : null,
		season: items[0]?.season ?? null,
		fixtures: items,
	}));
}

export interface DayGroup {
	/** "Saturday 21 November 2026", or null when the list is not grouped. */
	label: string | null;
	fixtures: Fixture[];
}

/**
 * Consecutive matches on the same day, under one heading. "auto" groups only
 * when some day has more than one match, so a club's one-match-a-week list
 * fills the grid instead of leaving a lone card under each date.
 */
export function byDay(
	fixtures: readonly Fixture[],
	timeZone: string | undefined,
	groupByDay: boolean | "auto" = "auto",
): { grouped: boolean; groups: DayGroup[] } {
	const dayOf = (f: Fixture) => (f.date ? formatLongDayHeading(f.date, timeZone) : "Date to be confirmed");
	const perDay = new Map<string, number>();
	for (const f of fixtures) perDay.set(dayOf(f), (perDay.get(dayOf(f)) ?? 0) + 1);
	const grouped = groupByDay === "auto" ? [...perDay.values()].some((n) => n > 1) : groupByDay;
	const groups: DayGroup[] = [];
	for (const f of fixtures) {
		const label = grouped ? dayOf(f) : null;
		const last = groups[groups.length - 1];
		if (last && last.label === label) last.fixtures.push(f);
		else groups.push({ label, fixtures: [f] });
	}
	return { grouped, groups };
}

/**
 * The home page: the live match, else the next one, else the latest result,
 * then up to `n` more of each. `upcoming` is soonest first and may include
 * live matches; `results` is newest first.
 */
export function homeMatches(
	upcoming: readonly Fixture[],
	results: readonly Fixture[],
	now: Date,
	n = 3,
): { featured: Fixture | null; comingUp: Fixture[]; recent: Fixture[] } {
	const live = upcoming.find((f) => f.status === "live");
	const next = upcoming.filter((f) => f.status !== "live" && isUpcoming(f, now));
	const done = results.filter(isResult);
	const featured = live ?? next[0] ?? done[0] ?? null;
	return {
		featured,
		comingUp: next.filter((f) => f !== featured).slice(0, n),
		recent: done.filter((f) => f !== featured).slice(0, n),
	};
}

export interface ClubRecord {
	won: number;
	drawn: number;
	lost: number;
}

/**
 * A club page's matches. `fixtures` are the club's matches, earliest first.
 * The record against our club counts from our side: "won" is our wins.
 */
export function clubMatches(
	fixtures: readonly Fixture[],
	club: string,
	ourClub: string | null,
	now: Date,
	recentCount = 4,
): { next: Fixture | null; recent: Fixture[]; headToHead: Fixture[]; ourRecord: ClubRecord } {
	const theirs = fixtures.filter((f) => f.home === club || f.away === club);
	const next = theirs.find((f) => isUpcoming(f, now)) ?? null;
	const recent = theirs.filter(isResult).reverse().slice(0, recentCount);
	const headToHead = club === ourClub || !ourClub ? [] : theirs.filter((f) => f.home === ourClub || f.away === ourClub);
	const ourRecord: ClubRecord = { won: 0, drawn: 0, lost: 0 };
	for (const f of headToHead.filter(isResult)) {
		const ours = f.home === ourClub ? f.homeScore : f.awayScore;
		const them = f.home === ourClub ? f.awayScore : f.homeScore;
		if (ours === null || them === null) continue;
		if (ours > them) ourRecord.won++;
		else if (ours < them) ourRecord.lost++;
		else ourRecord.drawn++;
	}
	return { next, recent, headToHead, ourRecord };
}

/** The competitions a club has matches in, each with its pool (the first one named). */
export function clubCompetitions(fixtures: readonly Fixture[], club: string): Map<string, string | null> {
	const out = new Map<string, string | null>();
	for (const f of fixtures) {
		if (!f.competition || (f.home !== club && f.away !== club)) continue;
		if (!out.has(f.competition)) out.set(f.competition, null);
		if (out.get(f.competition) === null && f.pool) out.set(f.competition, f.pool);
	}
	return out;
}

/** The distinct pools in a competition's matches, sorted. */
export function poolsOf(fixtures: readonly Fixture[]): string[] {
	return [...new Set(fixtures.map((f) => f.pool).filter((p): p is string => p !== null))].sort();
}

/** Whether a fixture belongs to a competition's season (matches without a season count). */
export function inSeason(f: Fixture, competition: string, season: string | null): boolean {
	return f.competition === competition && (!season || !f.season || f.season === season);
}
