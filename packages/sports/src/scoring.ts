// LEGACY (0.1.x), FROZEN. The plugin no longer imports this file: scoring
// and tables now come from @matchsheet/core. It stays only as the "before"
// side of core's MS-7 parity test (packages/core/tests/parity.test.ts),
// which imports it by relative path. It is not bundled (nothing in
// src/plugin.ts reaches it) and is excluded from this package's typecheck,
// as core checks it with tsconfig.parity.json. Remove it once the parity
// test keeps its own copy.
// scoring.ts — points-scheme registry and bonus-point computation.
//
// BUILD_PLAN.md M3 items 1-2: a per-match scoring-event log (try 5 /
// conversion 2 / penalty 3 / drop goal 3 / penalty try 7) plus configurable
// points schemes (15s league: 4/2/0 + bonus; 7s/10s tournament: 3/2/1, no
// bonus). This module is club-agnostic — club-specific competition names
// and which scheme applies to which competition live in the site's own
// config (astro.config.mjs), never hardcoded here.

export type ScoringEventType = "try" | "conversion" | "penalty" | "drop_goal" | "penalty_try";

export const SCORING_EVENT_POINTS: Record<ScoringEventType, number> = {
	try: 5,
	conversion: 2,
	penalty: 3,
	drop_goal: 3,
	penalty_try: 7,
};

export interface ScoringEvent {
	type: ScoringEventType;
	/** Reference to a `players` entry ID, when known (may be blank for a penalty try). */
	playerId?: string | null;
	/** Free-text player name, used when no player reference exists (e.g. opponent scorers). */
	playerName?: string | null;
	/** Match minute, 1-80+ for 15s, 1-14+ for 7s halves. Optional -- not always recorded. */
	minute?: number | null;
}

/** Sum the raw points a side's scoring-event log represents. */
export function sumScoringEvents(events: ScoringEvent[]): number {
	return events.reduce((total, e) => total + (SCORING_EVENT_POINTS[e.type] ?? 0), 0);
}

export interface PointsScheme {
	id: string;
	label: string;
	win: number;
	draw: number;
	loss: number;
	/** Bonus point for scoring >= this many tries in the match (0 disables). */
	fourTryBonusThreshold?: number;
	fourTryBonusPoints?: number;
	/** Bonus point for losing by this margin or less (0 disables). */
	losingBonusMargin?: number;
	losingBonusPoints?: number;
}

// Two built-in schemes per BUILD_PLAN.md M3 item 2. Sites/competitions
// select one by id in their own config; both are exported so a site can
// also define its own scheme objects with the same shape (extensible
// registry -- this is not a closed enum).
export const RUGBY_UNION_15S_LEAGUE: PointsScheme = {
	id: "rugby-union-15s-league",
	label: "15s League (4/2/0 + bonus)",
	win: 4,
	draw: 2,
	loss: 0,
	fourTryBonusThreshold: 4,
	fourTryBonusPoints: 1,
	losingBonusMargin: 7,
	losingBonusPoints: 1,
};

export const RUGBY_SEVENS_TOURNAMENT: PointsScheme = {
	id: "rugby-sevens-tournament",
	label: "7s/10s Tournament (3/2/1, no bonus)",
	win: 3,
	draw: 2,
	loss: 1,
};

export const BUILT_IN_SCHEMES: Record<string, PointsScheme> = {
	[RUGBY_UNION_15S_LEAGUE.id]: RUGBY_UNION_15S_LEAGUE,
	[RUGBY_SEVENS_TOURNAMENT.id]: RUGBY_SEVENS_TOURNAMENT,
};

export interface BonusInput {
	triesScored: number;
	pointsFor: number;
	pointsAgainst: number;
	won: boolean;
	drawn: boolean;
}

/**
 * Compute bonus points for one side of a completed match under a scheme.
 * Both bonus types can stack (a losing side can still score 4+ tries).
 * Returns 0 for schemes with no bonus rules configured (e.g. sevens).
 */
export function computeBonusPoints(scheme: PointsScheme, input: BonusInput): number {
	let bonus = 0;
	if (scheme.fourTryBonusThreshold && scheme.fourTryBonusPoints) {
		if (input.triesScored >= scheme.fourTryBonusThreshold) bonus += scheme.fourTryBonusPoints;
	}
	if (scheme.losingBonusMargin && scheme.losingBonusPoints) {
		const margin = input.pointsAgainst - input.pointsFor;
		if (!input.won && !input.drawn && margin > 0 && margin <= scheme.losingBonusMargin) {
			bonus += scheme.losingBonusPoints;
		}
	}
	return bonus;
}

/** Match points (not bonus) for a result under a scheme. */
export function resultPoints(scheme: PointsScheme, outcome: "win" | "draw" | "loss"): number {
	if (outcome === "win") return scheme.win;
	if (outcome === "draw") return scheme.draw;
	return scheme.loss;
}
