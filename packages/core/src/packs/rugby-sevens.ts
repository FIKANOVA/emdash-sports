// rugby-sevens.ts: rugby sevens. Reproduces today's emdash-sports
// "7s/10s Tournament" behaviour (3/2/1, no bonus).

import type { PointsScheme, SportPack } from "../pack";
import { RUGBY_UNION_COLUMNS, RUGBY_UNION_EVENT_TYPES, RUGBY_UNION_TIE_BREAKERS } from "./rugby-shared";

/** 3/2/1, no bonus. The id matches the old scheme id so stored settings keep working. */
export const RUGBY_SEVENS_TOURNAMENT: PointsScheme = {
	id: "rugby-sevens-tournament",
	label: "7s/10s tournament (3/2/1, no bonus)",
	win: 3,
	draw: 2,
	loss: 1,
	bonusRules: [],
};

export const rugbySevens: SportPack = {
	id: "rugby-sevens",
	label: "Rugby sevens",
	eventTypes: RUGBY_UNION_EVENT_TYPES,
	periods: { count: 2, minutes: 7, label: "Half" },
	pointsSchemes: [RUGBY_SEVENS_TOURNAMENT],
	defaultSchemeId: RUGBY_SEVENS_TOURNAMENT.id,
	tieBreakers: RUGBY_UNION_TIE_BREAKERS,
	// Sevens has no bonus points, so the bonus column is left out.
	columns: RUGBY_UNION_COLUMNS.filter((c) => !("field" in c) || c.field !== "bonus"),
};
