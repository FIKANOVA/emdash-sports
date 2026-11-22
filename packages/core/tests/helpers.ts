// Test helpers. All clubs here are fictional.
import type { Match, MatchEvent, Side, TeamRef } from "../src/index";

export const team = (id: string, name = id): TeamRef => ({ id, name });

/** `n` events of one type for one side. */
export function times(n: number, type: string, side: Side): MatchEvent[] {
	return Array.from({ length: n }, () => ({ type, team: side }));
}

let seq = 0;
export function match(home: TeamRef | null, away: TeamRef | null, rest: Partial<Match> = {}): Match {
	seq++;
	return { id: `m${seq}`, competition: "Fictional League", season: "2026", group: null, status: "ft", home, away, ...rest };
}
