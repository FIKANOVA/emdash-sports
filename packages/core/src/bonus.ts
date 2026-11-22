// bonus.ts: reusable bonus-rule builders. A pack may also write its own
// BonusRule objects; these cover the common shapes.

import { countOf, type BonusRule } from "./pack";

export interface EventCountBonusOptions {
	id: string;
	label: string;
	/** Event type to count, e.g. "try". */
	eventType: string;
	/** Award when the side's count is at least this. */
	threshold: number;
	/** Bonus points awarded. */
	points: number;
}

/**
 * Award `points` when a side records at least `threshold` events of one
 * type, whatever the result (a losing side can earn it too).
 * Rugby's four-try bonus is `eventCountBonus({ eventType: "try", threshold: 4, points: 1 })`.
 */
export function eventCountBonus(opts: EventCountBonusOptions): BonusRule {
	return {
		id: opts.id,
		label: opts.label,
		needsEvents: true,
		award: ({ own }) => (countOf(own.counts, opts.eventType) >= opts.threshold ? opts.points : 0),
	};
}

export interface LosingMarginBonusOptions {
	id: string;
	label: string;
	/** Award when a side loses by this many or fewer. */
	margin: number;
	/** Bonus points awarded. */
	points: number;
}

/**
 * Award `points` to a losing side whose defeat margin is between 1 and
 * `margin` inclusive. Reads only the score, so it applies to directly
 * entered scores too.
 */
export function losingMarginBonus(opts: LosingMarginBonusOptions): BonusRule {
	return {
		id: opts.id,
		label: opts.label,
		needsEvents: false,
		award: ({ own, opponent, outcome }) => {
			if (outcome !== "loss") return 0;
			const lostBy = opponent.score - own.score;
			return lostBy > 0 && lostBy <= opts.margin ? opts.points : 0;
		},
	};
}
