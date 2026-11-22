// football.ts: association football. Proves the pack model is not
// rugby-shaped (SPEC MS-8): no bonus rules, goal-based tie-breakers.

import type { PointsScheme, SportPack } from "../pack";

/** 3 for a win, 1 for a draw, 0 for a loss. */
export const FOOTBALL_LEAGUE: PointsScheme = {
	id: "football-league",
	label: "League (3/1/0)",
	win: 3,
	draw: 1,
	loss: 0,
	bonusRules: [],
};

export const football: SportPack = {
	id: "football",
	label: "Football",
	eventTypes: [
		{ id: "goal", label: "Goal", points: 1 },
		{ id: "penalty_goal", label: "Penalty goal", points: 1 },
		// Recorded against the side that benefits, so it counts for that side.
		{ id: "own_goal", label: "Own goal", points: 1 },
		{ id: "yellow_card", label: "Yellow card", points: 0 },
		{ id: "red_card", label: "Red card", points: 0 },
	],
	periods: { count: 2, minutes: 45, label: "Half" },
	pointsSchemes: [FOOTBALL_LEAGUE],
	defaultSchemeId: FOOTBALL_LEAGUE.id,
	tieBreakers: [{ kind: "points" }, { kind: "difference" }, { kind: "scored" }, { kind: "name" }],
	columns: [
		{ field: "played", abbr: "P", label: "Played" },
		{ field: "won", abbr: "W", label: "Won" },
		{ field: "drawn", abbr: "D", label: "Drawn" },
		{ field: "lost", abbr: "L", label: "Lost" },
		{ field: "pointsFor", abbr: "GF", label: "Goals for" },
		{ field: "pointsAgainst", abbr: "GA", label: "Goals against" },
		{ field: "pointsDiff", abbr: "GD", label: "Goal difference" },
		{ field: "points", abbr: "Pts", label: "Points" },
	],
};
