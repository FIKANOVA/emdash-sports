// packs/index.ts: the built-in sport packs and lookups.

import type { PointsScheme, SportPack } from "../pack";
import { football } from "./football";
import { rugbySevens } from "./rugby-sevens";
import { rugbyUnion15s } from "./rugby-union-15s";

export { football, FOOTBALL_LEAGUE } from "./football";
export { rugbySevens, RUGBY_SEVENS_TOURNAMENT } from "./rugby-sevens";
export { rugbyUnion15s, RUGBY_UNION_15S_LEAGUE, RUGBY_TRY_BONUS, RUGBY_LOSING_BONUS } from "./rugby-union-15s";
export { RUGBY_UNION_EVENT_TYPES, RUGBY_UNION_TIE_BREAKERS, RUGBY_UNION_COLUMNS } from "./rugby-shared";

/** The packs shipped with version 1, keyed by id. */
export const BUILT_IN_PACKS: Readonly<Record<string, SportPack>> = Object.freeze({
	[rugbyUnion15s.id]: rugbyUnion15s,
	[rugbySevens.id]: rugbySevens,
	[football.id]: football,
});

/** A pack by id from `packs` (built-in packs by default), or undefined. */
export function getPack(id: string, packs: Readonly<Record<string, SportPack>> = BUILT_IN_PACKS): SportPack | undefined {
	return Object.prototype.hasOwnProperty.call(packs, id) ? packs[id] : undefined;
}

/**
 * Find the pack and scheme for a scheme id across `packs`. Lets sites that
 * stored only a scheme id (such as "rugby-union-15s-league") resolve both.
 */
export function findScheme(
	schemeId: string,
	packs: Readonly<Record<string, SportPack>> = BUILT_IN_PACKS,
): { pack: SportPack; scheme: PointsScheme } | undefined {
	for (const pack of Object.values(packs)) {
		const scheme = pack.pointsSchemes.find((s) => s.id === schemeId);
		if (scheme) return { pack, scheme };
	}
	return undefined;
}
