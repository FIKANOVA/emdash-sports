// pack.ts: the sport-pack contract (SPEC M2).
//
// A sport pack is data plus small pure functions. The sports plugin knows
// nothing about any one sport; everything sport-specific lives in a pack.

import type { EventCounts, Outcome, Side, SideSummary, StandingRow } from "./model";

/** An event type a pack recognises, with the points it adds to the side's score. */
export interface EventTypeDef {
	/** Stable id stored in match events, e.g. "try". */
	id: string;
	/** Human label, e.g. "Try". */
	label: string;
	/** Score points the event adds. 0 for non-scoring events such as cards. */
	points: number;
}

/** How a match is divided in time. */
export interface PeriodsDef {
	/** Number of regulation periods, e.g. 2. */
	count: number;
	/** Length of each regulation period in minutes. */
	minutes: number;
	/** Singular label for one period, e.g. "Half". */
	label: string;
}

/** What a bonus rule sees for one side of one completed match. */
export interface BonusContext {
	side: Side;
	/** The side being assessed. */
	own: SideSummary;
	/** The opposing side. */
	opponent: SideSummary;
	outcome: Outcome;
}

/** A pure function awarding bonus table points to one side of a match. */
export interface BonusRule {
	id: string;
	label: string;
	/**
	 * True when the rule reads event counts. When a side has no event data
	 * (no events and no recorded counts) such a rule awards 0 (SPEC M4, MS-9).
	 */
	needsEvents: boolean;
	/** Bonus points for this side. Must be pure and return a non-negative integer. */
	award(ctx: BonusContext): number;
}

/** How table points are awarded for results. */
export interface PointsScheme {
	/** Stable id, stored in settings, e.g. "rugby-union-15s-league". */
	id: string;
	label: string;
	win: number;
	draw: number;
	loss: number;
	/** Bonus rules applied to each side of each match. Empty for no bonuses. */
	bonusRules: BonusRule[];
}

/**
 * One ordered tie-breaker. Rows equal on every earlier tie-breaker are
 * compared with the next one.
 *
 * - "points": table points, higher first.
 * - "difference": pointsDiff, higher first.
 * - "scored": pointsFor, higher first.
 * - "wins": matches won, higher first.
 * - "eventCount": count of `eventType` scored (e.g. tries), higher first.
 * - "headToHead": table points (result plus bonus) earned in matches
 *   between the tied teams only, higher first.
 * - "name": team name A to Z, a final deterministic order.
 */
export type TieBreaker =
	| { kind: "points" }
	| { kind: "difference" }
	| { kind: "scored" }
	| { kind: "wins" }
	| { kind: "eventCount"; eventType: string }
	| { kind: "headToHead" }
	| { kind: "name" };

/** StandingRow fields a table column can show. */
export type StandingField = Exclude<keyof StandingRow, "team" | "counts" | "isOverride">;

/**
 * A table column. Either a numeric row field, or the count of one event
 * type (for example a "Tries" column).
 */
export type TableColumn =
	| { field: StandingField; abbr: string; label: string }
	| { eventCount: string; abbr: string; label: string };

/** A complete sport definition. */
export interface SportPack {
	/** Stable id stored in settings, e.g. "rugby-union-15s". */
	id: string;
	label: string;
	eventTypes: EventTypeDef[];
	periods: PeriodsDef;
	/** At least one scheme. */
	pointsSchemes: PointsScheme[];
	/** Id of the scheme used when a competition does not pick one. */
	defaultSchemeId: string;
	/** Ordered tie-breakers for tables. */
	tieBreakers: TieBreaker[];
	/** Columns, in display order. */
	columns: TableColumn[];
}

/** Read a count from an EventCounts map, treating a missing type as 0. */
export function countOf(counts: EventCounts, eventType: string): number {
	return counts[eventType] ?? 0;
}
