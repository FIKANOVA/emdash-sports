// form.ts: recent results ("last five") for each team in a table, worked out
// from the same fixtures the page already loaded.

import type { Fixture } from "./content";

export type FormResult = "W" | "D" | "L";

/**
 * The last `n` results for `team`, oldest first, in one competition (and
 * season and pool, when given). Fixtures must be sorted by date.
 */
export function formFor(
	fixtures: readonly Fixture[],
	team: string,
	slice: { competition: string; season?: string | null; pool?: string | null },
	n = 5,
): FormResult[] {
	const out: FormResult[] = [];
	for (const f of fixtures) {
		if (f.status !== "ft" || f.homeScore === null || f.awayScore === null) continue;
		if (f.competition !== slice.competition) continue;
		if (slice.season && f.season && f.season !== slice.season) continue;
		if (slice.pool && f.pool !== slice.pool) continue;
		const side = f.home === team ? "home" : f.away === team ? "away" : null;
		if (!side) continue;
		const ours = side === "home" ? f.homeScore : f.awayScore;
		const theirs = side === "home" ? f.awayScore : f.homeScore;
		out.push(ours > theirs ? "W" : ours < theirs ? "L" : "D");
	}
	return out.slice(-n);
}

export const FORM_WORDS: Record<FormResult, string> = { W: "Won", D: "Drawn", L: "Lost" };
