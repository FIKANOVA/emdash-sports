// sport.ts: what the pages need from a competition's sport pack: event
// labels and points, period names and the main scoring event. Packs come
// from @matchsheet/core, the same rules the Sports plugin uses for tables.

import { BUILT_IN_PACKS, getPack, type SportPack } from "@matchsheet/core";
import type { MatchEvent } from "./content";

const DEFAULT_PACK = "rugby-union-15s";

export function packFor(sport: string | null | undefined): SportPack {
	return getPack(sport ?? DEFAULT_PACK) ?? (BUILT_IN_PACKS[DEFAULT_PACK] as SportPack);
}

export type EventIcon = "try" | "kick" | "goal" | "yellow" | "red" | "sub" | "other";

const ICONS: Record<string, EventIcon> = {
	try: "try",
	penalty_try: "try",
	conversion: "kick",
	penalty: "kick",
	drop_goal: "kick",
	goal: "goal",
	penalty_goal: "goal",
	own_goal: "goal",
	yellow_card: "yellow",
	red_card: "red",
	substitution: "sub",
};

export interface EventInfo {
	label: string;
	points: number;
	icon: EventIcon;
}

export function eventInfo(pack: SportPack, type: string): EventInfo {
	const def = pack.eventTypes.find((e) => e.id === type);
	const label = def?.label ?? type.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
	return { label, points: def?.points ?? 0, icon: ICONS[type] ?? "other" };
}

/** The score after each event, in event order. */
export function runningScores(pack: SportPack, events: readonly MatchEvent[]): Array<{ home: number; away: number }> {
	let home = 0;
	let away = 0;
	return events.map((e) => {
		const points = eventInfo(pack, e.type).points;
		if (e.team === "home") home += points;
		else away += points;
		return { home, away };
	});
}

const ORDINALS = ["First", "Second", "Third", "Fourth"];

/** "First half", "Second half", or "Period 3" for packs with other periods. */
export function periodName(pack: SportPack, period: number): string {
	const { count, label } = pack.periods;
	if (count === 2 && /half/i.test(label)) return `${ORDINALS[period - 1] ?? "Extra"} half`;
	return `${label} ${period}`;
}

/** The highest-value frequent scoring event: tries in rugby, goals in football. */
export function mainScoringEvent(pack: SportPack): { id: string; label: string } | null {
	const first = pack.eventTypes.find((e) => e.points > 0);
	return first ? { id: first.id, label: first.label } : null;
}

/** One of our players, as the match centre shows them. */
export interface SquadInfo {
	slug: string;
	number: number | null;
	position: string | null;
}

/**
 * Top scorers for the pack's main scoring event (tries, goals) across the
 * given results, from match events that name a player.
 */
export function topScorers(
	pack: SportPack,
	fixtures: ReadonlyArray<{ status: string; home: string; away: string; events: readonly MatchEvent[] }>,
	limit = 5,
): Array<{ name: string; club: string; count: number }> {
	const main = mainScoringEvent(pack);
	if (!main) return [];
	const tally = new Map<string, { name: string; club: string; count: number }>();
	for (const f of fixtures) {
		if (f.status !== "ft") continue;
		for (const e of f.events) {
			if (e.type !== main.id || !e.playerName) continue;
			const club = e.team === "home" ? f.home : f.away;
			const key = `${club}::${e.playerName}`;
			const row = tally.get(key) ?? { name: e.playerName, club, count: 0 };
			row.count++;
			tally.set(key, row);
		}
	}
	return [...tally.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}
