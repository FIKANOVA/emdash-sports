// rugby-shared.ts: event types, tie-breakers and columns shared by the two
// rugby union packs. Values match packages/sports/src/scoring.ts so
// existing results reproduce exactly (SPEC MS-7).

import type { EventTypeDef, TableColumn, TieBreaker } from "../pack";

export const RUGBY_UNION_EVENT_TYPES: EventTypeDef[] = [
	{ id: "try", label: "Try", points: 5 },
	{ id: "conversion", label: "Conversion", points: 2 },
	{ id: "penalty", label: "Penalty goal", points: 3 },
	{ id: "drop_goal", label: "Drop goal", points: 3 },
	{ id: "penalty_try", label: "Penalty try", points: 7 },
	{ id: "yellow_card", label: "Yellow card", points: 0 },
	{ id: "red_card", label: "Red card", points: 0 },
];

/**
 * Today's emdash-sports order: points, points difference, points scored,
 * then name. Kept as the default so existing tables do not change (MS-7).
 * A competition wanting tries or head to head can pass its own list to
 * computeTable.
 */
export const RUGBY_UNION_TIE_BREAKERS: TieBreaker[] = [
	{ kind: "points" },
	{ kind: "difference" },
	{ kind: "scored" },
	{ kind: "name" },
];

export const RUGBY_UNION_COLUMNS: TableColumn[] = [
	{ field: "played", abbr: "P", label: "Played" },
	{ field: "won", abbr: "W", label: "Won" },
	{ field: "drawn", abbr: "D", label: "Drawn" },
	{ field: "lost", abbr: "L", label: "Lost" },
	{ field: "pointsFor", abbr: "PF", label: "Points for" },
	{ field: "pointsAgainst", abbr: "PA", label: "Points against" },
	{ field: "pointsDiff", abbr: "PD", label: "Points difference" },
	{ field: "bonus", abbr: "B", label: "Bonus points" },
	{ field: "points", abbr: "Pts", label: "Table points" },
];
