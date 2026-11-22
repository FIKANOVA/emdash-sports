// @matchsheet/core: shared, pure TypeScript for the MatchSheet plugins.
// No imports from emdash, astro or cloudflare:* (SPEC MS-5). See API.md.

export type {
	Side,
	MatchEvent,
	TeamRef,
	MatchStatus,
	Scoreline,
	EventCounts,
	Match,
	Outcome,
	SideSummary,
	MatchSummary,
	StandingRow,
	OverrideRowData,
	StandingsOverride,
	TableSlice,
} from "./model";

export type {
	EventTypeDef,
	PeriodsDef,
	BonusContext,
	BonusRule,
	PointsScheme,
	TieBreaker,
	StandingField,
	TableColumn,
	SportPack,
} from "./pack";
export { countOf } from "./pack";

export { eventCountBonus, losingMarginBonus } from "./bonus";
export type { EventCountBonusOptions, LosingMarginBonusOptions } from "./bonus";

export {
	eventPoints,
	deriveScore,
	tallyEvents,
	unknownEvents,
	resolveScore,
	summariseMatch,
	resultPoints,
	bonusPoints,
} from "./score";

export { computeTable, resolveScheme, inSlice, rankRows, headToHeadPoints } from "./table";
export type { ComputeTableOptions, RankContext } from "./table";

export { seedKnockoutFromPools, pairBracket, DEFAULT_SEEDING_TIE_BREAKERS } from "./seeding";
export type { PoolResult, KnockoutSeed } from "./seeding";

export { validatePack } from "./validate";

export {
	BUILT_IN_PACKS,
	getPack,
	findScheme,
	rugbyUnion15s,
	rugbySevens,
	football,
	RUGBY_UNION_15S_LEAGUE,
	RUGBY_SEVENS_TOURNAMENT,
	FOOTBALL_LEAGUE,
	RUGBY_TRY_BONUS,
	RUGBY_LOSING_BONUS,
	RUGBY_UNION_EVENT_TYPES,
	RUGBY_UNION_TIE_BREAKERS,
	RUGBY_UNION_COLUMNS,
} from "./packs/index";
