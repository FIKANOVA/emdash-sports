// rugby-union-15s.ts: rugby union (15s). Reproduces today's emdash-sports
// "15s League" behaviour (SPEC M2, MS-7).

import { eventCountBonus, losingMarginBonus } from "../bonus";
import type { PointsScheme, SportPack } from "../pack";
import { RUGBY_UNION_COLUMNS, RUGBY_UNION_EVENT_TYPES, RUGBY_UNION_TIE_BREAKERS } from "./rugby-shared";

/** Four or more tries in a match: +1, win or lose. */
export const RUGBY_TRY_BONUS = eventCountBonus({
	id: "try-bonus",
	label: "Four or more tries",
	eventType: "try",
	threshold: 4,
	points: 1,
});

/** Lose by seven points or fewer: +1. */
export const RUGBY_LOSING_BONUS = losingMarginBonus({
	id: "losing-bonus",
	label: "Lose by 7 or fewer",
	margin: 7,
	points: 1,
});

/** 4/2/0 with try and losing bonus. The id matches the old scheme id so stored settings keep working. */
export const RUGBY_UNION_15S_LEAGUE: PointsScheme = {
	id: "rugby-union-15s-league",
	label: "15s league (4/2/0 + bonus)",
	win: 4,
	draw: 2,
	loss: 0,
	bonusRules: [RUGBY_TRY_BONUS, RUGBY_LOSING_BONUS],
};

export const rugbyUnion15s: SportPack = {
	id: "rugby-union-15s",
	label: "Rugby union (15s)",
	eventTypes: RUGBY_UNION_EVENT_TYPES,
	periods: { count: 2, minutes: 40, label: "Half" },
	pointsSchemes: [RUGBY_UNION_15S_LEAGUE],
	defaultSchemeId: RUGBY_UNION_15S_LEAGUE.id,
	tieBreakers: RUGBY_UNION_TIE_BREAKERS,
	columns: RUGBY_UNION_COLUMNS,
};
