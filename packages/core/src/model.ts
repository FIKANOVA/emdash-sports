// model.ts: the match and table data model shared by every MatchSheet plugin.
//
// Pure types only. Nothing here imports from emdash, astro or cloudflare:*
// (SPEC MS-5), so the same model works in plugins, the starter site, tests
// and any future live-scores service.

/** Which side of a fixture an event or score belongs to. */
export type Side = "home" | "away";

/**
 * One thing that happened in a match (SPEC M4). The score is derived from
 * these using the competition's sport pack. `type` must be one of the pack's
 * event type ids; unknown types count for zero points.
 */
export interface MatchEvent {
	/** Event type id from the sport pack, e.g. "try" or "goal". */
	type: string;
	/** The side credited with the event (for an own goal, the side that benefits). */
	team: Side;
	/** Reference to a player entry id, when known. */
	playerRef?: string | null;
	/** Free-text player name, used when no player entry exists (e.g. opposition scorers). */
	playerName?: string | null;
	/** Match minute, when recorded. */
	minute?: number | null;
	/** 1-based period number (1 = first half), when recorded. */
	period?: number | null;
}

/** A team as tables and seeding see it. */
export interface TeamRef {
	id: string;
	name: string;
	slug?: string | null;
	logo?: string | null;
}

/** Only "ft" (full time) matches count towards a table. */
export type MatchStatus = "upcoming" | "live" | "ft" | "cancelled";

/** A final score entered directly. */
export interface Scoreline {
	home: number;
	away: number;
}

/** Per-side counts of event types, keyed by event type id, e.g. { try: 4 }. */
export type EventCounts = Record<string, number>;

/**
 * A fixture. A result can be recorded in either or both of two ways:
 *
 * - `events`: the full event list; the score is derived from it.
 * - `score`: a final score entered directly (SPEC M4, MS-9).
 *
 * When `score` is present it is authoritative for the result, because an
 * event list is often incomplete (for example, only the try scorers were
 * written down). Events, when present, still supply the event counts that
 * bonus rules and event-count tie-breakers read.
 *
 * `counts` is for sites that record only totals per side (such as "home
 * tries: 4") without a full event list. It is used only when a side has no
 * events. With neither events nor counts, event-dependent bonuses count as
 * zero.
 */
export interface Match {
	id: string;
	competition: string;
	season?: string | null;
	/** Pool or group within the competition, when there is one. */
	group?: string | null;
	status: MatchStatus;
	home: TeamRef | null;
	away: TeamRef | null;
	events?: MatchEvent[] | null;
	score?: Scoreline | null;
	counts?: { home?: EventCounts | null; away?: EventCounts | null } | null;
}

/** Result of a match from one side's point of view. */
export type Outcome = "win" | "draw" | "loss";

/** One side of a resolved match, as bonus rules see it. */
export interface SideSummary {
	team: TeamRef;
	score: number;
	/** Event type counts for this side (from events, else from `Match.counts`, else empty). */
	counts: EventCounts;
	/** True when the counts came from events or recorded totals, false when nothing was recorded. */
	hasEventData: boolean;
	outcome: Outcome;
}

/** A completed match with both teams and a known score. */
export interface MatchSummary {
	match: Match;
	home: SideSummary;
	away: SideSummary;
	/** Where the score came from. */
	scoreSource: "score" | "events";
}

/** One row of a league table. */
export interface StandingRow {
	team: TeamRef;
	played: number;
	won: number;
	drawn: number;
	lost: number;
	/** Points (rugby) or goals (football) scored. */
	pointsFor: number;
	/** Points or goals conceded. */
	pointsAgainst: number;
	/** pointsFor minus pointsAgainst. */
	pointsDiff: number;
	/** Bonus table points earned (always 0 for packs without bonus rules). */
	bonus: number;
	/** Table points, including bonus. */
	points: number;
	/** Event type counts scored across all matches, e.g. { try: 23 }. */
	counts: EventCounts;
	/** True when an editor override set this row rather than computation. */
	isOverride?: boolean;
}

/** The numeric fields an override supplies. `counts` is optional. */
export type OverrideRowData = Omit<StandingRow, "team" | "isOverride" | "counts"> & {
	counts?: EventCounts;
};

/**
 * An editor-corrected table row. It replaces the computed row for that team
 * completely and is never recomputed away. Used, for example, when other
 * clubs' results are not in the CMS.
 */
export interface StandingsOverride {
	teamId: string;
	/** Display name, used only when the team has no computed row. Defaults to the id. */
	teamName?: string | null;
	competition: string;
	season?: string | null;
	group?: string | null;
	row: OverrideRowData;
}

/** A competition, season and group selection. `undefined` fields match anything. */
export interface TableSlice {
	competition?: string;
	season?: string | null;
	group?: string | null;
}
