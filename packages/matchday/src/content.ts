// content.ts: read site entries for the reminder sweep and map them to
// the shapes the sweep needs.
//
// Collection names arrive from settings (settings.ts); nothing here names
// one. Field names inside an entry are the documented contract (README,
// "Fields the plugin reads") and match MatchSheet Sports, so one fixtures
// collection feeds both plugins.

import type { MatchStatus, Scoreline, TeamRef } from "@matchsheet/core";

/** The slice of an EmDash content item the sweep reads. */
export interface ContentRow {
	id: string;
	slug: string | null;
	status: string;
	data: Record<string, unknown>;
	updatedAt?: string;
}

/** The slice of `ctx.content` the sweep needs, so tests can supply a fake. */
export interface ContentReader {
	list(
		collection: string,
		options?: { limit?: number; cursor?: string; where?: Record<string, { gte: string; lte: string }> },
	): Promise<{ items: ContentRow[]; cursor?: string; hasMore: boolean }>;
}

const PAGE_SIZE = 100;
/** Pages read of one collection. Each is a call (budget.ts). */
const MAX_PAGES = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The days a sweep is interested in, in epoch milliseconds. */
export interface DateWindow {
	field: string;
	from: number;
	to: number;
}

/**
 * Entries of a collection, up to a few pages. When there is more than one
 * page and the site has the date field, only entries around the window are
 * read, so a league's whole history does not use up the run.
 */
export async function listEntries(
	content: ContentReader,
	collection: string,
	publishedOnly: boolean,
	window?: DateWindow,
): Promise<{ rows: ContentRow[]; truncated: boolean }> {
	let page = await content.list(collection, { limit: PAGE_SIZE });
	let where: Record<string, { gte: string; lte: string }> | undefined;
	if (page.hasMore && window) {
		// A day wider each way: stored times may carry any UTC offset.
		const near = { [window.field]: { gte: new Date(window.from - DAY_MS).toISOString(), lte: new Date(window.to + DAY_MS).toISOString() } };
		try {
			page = await content.list(collection, { limit: PAGE_SIZE, where: near });
			where = near;
		} catch {
			// The site has no such field, so page through instead.
		}
	}
	const rows = [...page.items];
	for (let pages = 1; page.hasMore && page.cursor && pages < MAX_PAGES; pages += 1) {
		page = await content.list(collection, { limit: PAGE_SIZE, cursor: page.cursor, ...(where ? { where } : {}) });
		rows.push(...page.items);
	}
	return { rows: publishedOnly ? rows.filter((row) => row.status === "published") : rows, truncated: page.hasMore };
}

// -- Value helpers -----------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toText(value: unknown): string | null {
	if (typeof value === "string") return value.trim() === "" ? null : value.trim();
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	return null;
}

function toNum(value: unknown): number | null {
	if (value === null || value === undefined || value === "") return null;
	const n = Number(value);
	return Number.isFinite(n) ? n : null;
}

function toTime(value: unknown): number | null {
	const text = toText(value);
	if (!text) return null;
	const t = Date.parse(text);
	return Number.isFinite(t) ? t : null;
}

/** Same status vocabulary as MatchSheet Sports. */
export function toStatus(raw: unknown): MatchStatus {
	const s = String(raw ?? "").trim().toLowerCase();
	if (s === "ft" || s === "completed" || s === "full-time" || s === "full time" || s === "result") return "ft";
	if (s === "live" || s === "in-play") return "live";
	if (s === "cancelled" || s === "postponed" || s === "abandoned") return "cancelled";
	return "upcoming";
}

// -- Teams -------------------------------------------------------------------

/** Entry names (teams, competitions) keyed by lower-cased entry id and slug. */
export type TeamNames = Map<string, string>;
export type EntryNames = TeamNames;

export function entryNames(rows: readonly ContentRow[]): EntryNames {
	const names: EntryNames = new Map();
	for (const row of rows) {
		const name = toText(row.data.name) ?? toText(row.data.title) ?? toText(row.data.short_name);
		if (!name) continue;
		names.set(row.id.toLowerCase(), name);
		if (row.slug) names.set(row.slug.toLowerCase(), name);
	}
	return names;
}

/**
 * The site's own clubs: team entries marked `is_home_club`, by name. Empty
 * when none is marked, and then every match counts.
 */
export function homeClubNames(rows: readonly ContentRow[]): Set<string> {
	const own = rows.filter((row) => row.data.is_home_club === true || row.data.is_home_club === 1);
	return new Set(entryNames(own).values());
}

/** Whether supporters of these clubs care about this match. */
export function isOwnMatch(notice: Pick<FixtureNotice, "home" | "away">, own: ReadonlySet<string>): boolean {
	return own.size === 0 || [notice.home, notice.away].some((team) => team !== null && own.has(team.name));
}

/** Team names from the teams collection. */
export const teamNames = entryNames;

/** A stored team reference (string id, slug or name, or an object) as a core TeamRef. */
export function teamRef(ref: unknown, names: TeamNames): TeamRef | null {
	const r = isRecord(ref) ? ref : null;
	const key = r ? (toText(r.id) ?? toText(r.slug) ?? toText(r.name)) : toText(ref);
	if (!key) return null;
	const name = (r && (toText(r.name) ?? toText(r.title))) ?? names.get(key.toLowerCase()) ?? key;
	return { id: key, name, slug: r ? toText(r.slug) : null };
}

// -- Fixtures and events -----------------------------------------------------

/** A fixture as the sweep sees it. Uses the core model's types (SPEC M4). */
export interface FixtureNotice {
	id: string;
	/** Kick-off as stored, for the email text. */
	kickoffText: string | null;
	/** Kick-off in epoch milliseconds, when it parses. */
	kickoff: number | null;
	/** Last edit time, used as the result time when there is no kick-off. */
	updated: number | null;
	status: MatchStatus;
	home: TeamRef | null;
	away: TeamRef | null;
	/** Final score, when entered directly. */
	score: Scoreline | null;
	/** Competition display name, or the stored reference when no entry names it. */
	competition: string | null;
	venue: string | null;
}

/** A stored competition reference (id, slug, name or object) as a display name. */
export function competitionName(ref: unknown, competitions: EntryNames): string | null {
	if (isRecord(ref)) {
		const named = toText(ref.name) ?? toText(ref.title);
		if (named) return named;
		const key = toText(ref.id) ?? toText(ref.slug);
		return key ? (competitions.get(key.toLowerCase()) ?? key) : null;
	}
	const key = toText(ref);
	return key ? (competitions.get(key.toLowerCase()) ?? key) : null;
}

export function toFixtureNotice(row: ContentRow, names: TeamNames, competitions: EntryNames = new Map()): FixtureNotice {
	const d = row.data;
	const kickoffText = toText(d.date) ?? toText(d.kickoff);
	const home = toNum(d.home_score);
	const away = toNum(d.away_score);
	const competition = competitionName(d.competition, competitions);
	return {
		id: row.id,
		kickoffText,
		kickoff: toTime(kickoffText),
		updated: toTime(row.updatedAt),
		status: toStatus(d.match_status ?? d.status),
		home: teamRef(d.home_team, names),
		away: teamRef(d.away_team, names),
		score: home === null || away === null ? null : { home, away },
		competition,
		venue: toText(d.venue),
	};
}

/** A non-match event (a dinner, a sevens day) that gets a pre-event reminder only. */
export interface EventNotice {
	id: string;
	title: string;
	startText: string | null;
	start: number | null;
	venue: string | null;
}

export function toEventNotice(row: ContentRow): EventNotice {
	const d = row.data;
	const startText = toText(d.event_date) ?? toText(d.date) ?? toText(d.start);
	return {
		id: row.id,
		title: toText(d.title) ?? toText(d.name) ?? "An upcoming event",
		startText,
		start: toTime(startText),
		venue: toText(d.venue),
	};
}

/** Title and summary of a published news entry, for the fan-out email. */
export function newsSummary(content: Record<string, unknown>): { title: string; excerpt: string } {
	const data = isRecord(content.data) ? content.data : {};
	const title = toText(content.title) ?? toText(data.title) ?? "New post";
	const excerpt = toText(content.excerpt) ?? toText(data.excerpt) ?? "Read the latest post on our website.";
	return { title, excerpt };
}
