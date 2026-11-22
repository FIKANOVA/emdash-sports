// score.ts: score derivation from match events (SPEC M4) and per-match
// table points.

import type { EventCounts, Match, MatchEvent, MatchSummary, Outcome, Scoreline, Side, SideSummary } from "./model";
import type { BonusContext, PointsScheme, SportPack } from "./pack";

/** Points one event adds under a pack. Unknown event types score 0. */
export function eventPoints(pack: SportPack, type: string): number {
	return pack.eventTypes.find((t) => t.id === type)?.points ?? 0;
}

/** Score derived from an event list. An empty or missing list gives 0-0. */
export function deriveScore(pack: SportPack, events: readonly MatchEvent[] | null | undefined): Scoreline {
	const score: Scoreline = { home: 0, away: 0 };
	for (const e of events ?? []) score[e.team] += eventPoints(pack, e.type);
	return score;
}

/** Count events by type for each side. Includes non-scoring and unknown types. */
export function tallyEvents(events: readonly MatchEvent[] | null | undefined): Record<Side, EventCounts> {
	const tally: Record<Side, EventCounts> = { home: {}, away: {} };
	for (const e of events ?? []) {
		const side = tally[e.team];
		side[e.type] = (side[e.type] ?? 0) + 1;
	}
	return tally;
}

/** Events in the list whose type the pack does not define. Useful for validation messages. */
export function unknownEvents(pack: SportPack, events: readonly MatchEvent[] | null | undefined): MatchEvent[] {
	const known = new Set(pack.eventTypes.map((t) => t.id));
	return (events ?? []).filter((e) => !known.has(e.type));
}

/**
 * The result of a match, or null when it has none: no score and no events.
 * A direct `score` wins over events (see `Match`).
 */
export function resolveScore(
	pack: SportPack,
	match: Pick<Match, "score" | "events">,
): { score: Scoreline; source: "score" | "events" } | null {
	if (match.score) return { score: { home: match.score.home, away: match.score.away }, source: "score" };
	if (match.events && match.events.length > 0) return { score: deriveScore(pack, match.events), source: "events" };
	return null;
}

function outcomeOf(own: number, other: number): Outcome {
	if (own > other) return "win";
	if (own < other) return "loss";
	return "draw";
}

/**
 * Summarise a match for table computation. Returns null unless the match is
 * full time ("ft"), has both teams, and has a result.
 */
export function summariseMatch(pack: SportPack, match: Match): MatchSummary | null {
	if (match.status !== "ft" || !match.home || !match.away) return null;
	const resolved = resolveScore(pack, match);
	if (!resolved) return null;

	const hasEvents = !!match.events && match.events.length > 0;
	const tally = hasEvents ? tallyEvents(match.events) : null;

	const side = (s: Side, team: NonNullable<Match["home"]>): SideSummary => {
		const own = resolved.score[s];
		const other = resolved.score[s === "home" ? "away" : "home"];
		const recorded = match.counts?.[s] ?? null;
		const counts: EventCounts = tally ? tally[s] : recorded ? { ...recorded } : {};
		return { team, score: own, counts, hasEventData: !!tally || !!recorded, outcome: outcomeOf(own, other) };
	};

	return {
		match,
		home: side("home", match.home),
		away: side("away", match.away),
		scoreSource: resolved.source,
	};
}

/** Table points for a result, before bonus. */
export function resultPoints(scheme: PointsScheme, outcome: Outcome): number {
	if (outcome === "win") return scheme.win;
	if (outcome === "draw") return scheme.draw;
	return scheme.loss;
}

/**
 * Total bonus points for one side of a summarised match under a scheme.
 * Rules that need events award 0 when the side has no event data.
 */
export function bonusPoints(scheme: PointsScheme, summary: MatchSummary, side: Side): number {
	const own = summary[side];
	const ctx: BonusContext = {
		side,
		own,
		opponent: summary[side === "home" ? "away" : "home"],
		outcome: own.outcome,
	};
	let total = 0;
	for (const rule of scheme.bonusRules) {
		if (rule.needsEvents && !own.hasEventData) continue;
		total += rule.award(ctx);
	}
	return total;
}
