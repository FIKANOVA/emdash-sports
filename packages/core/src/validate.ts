// validate.ts: structural checks for a sport pack, so a contributed pack
// fails loudly in its own tests rather than producing a wrong table.

import type { SportPack } from "./pack";

const ID = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/** Problems with a pack, as readable messages. An empty array means the pack is valid. */
export function validatePack(pack: SportPack): string[] {
	const problems: string[] = [];
	const dupes = (ids: string[], what: string): void => {
		const seen = new Set<string>();
		for (const id of ids) {
			if (seen.has(id)) problems.push(`Duplicate ${what} id "${id}"`);
			seen.add(id);
		}
	};

	if (!ID.test(pack.id)) problems.push(`Pack id "${pack.id}" must be lower-case letters, digits, "-" or "_"`);
	if (!pack.label.trim()) problems.push("Pack label is empty");

	if (pack.eventTypes.length === 0) problems.push("Pack has no event types");
	dupes(pack.eventTypes.map((t) => t.id), "event type");
	for (const t of pack.eventTypes) {
		if (!ID.test(t.id)) problems.push(`Event type id "${t.id}" is not a valid id`);
		if (!Number.isInteger(t.points) || t.points < 0) problems.push(`Event type "${t.id}" points must be a whole number of 0 or more`);
	}

	if (!Number.isInteger(pack.periods.count) || pack.periods.count < 1) problems.push("Periods count must be at least 1");
	if (!(pack.periods.minutes > 0)) problems.push("Period length must be more than 0 minutes");

	if (pack.pointsSchemes.length === 0) problems.push("Pack has no points schemes");
	dupes(pack.pointsSchemes.map((s) => s.id), "points scheme");
	if (!pack.pointsSchemes.some((s) => s.id === pack.defaultSchemeId)) {
		problems.push(`Default scheme "${pack.defaultSchemeId}" is not one of the pack's schemes`);
	}
	for (const s of pack.pointsSchemes) {
		for (const [k, v] of [["win", s.win], ["draw", s.draw], ["loss", s.loss]] as const) {
			if (!Number.isFinite(v)) problems.push(`Scheme "${s.id}" ${k} points must be a number`);
		}
		dupes(s.bonusRules.map((r) => r.id), `bonus rule in scheme "${s.id}"`);
	}

	const eventIds = new Set(pack.eventTypes.map((t) => t.id));
	if (pack.tieBreakers.length === 0) problems.push("Pack has no tie-breakers");
	for (const tb of pack.tieBreakers) {
		if (tb.kind === "eventCount" && !eventIds.has(tb.eventType)) {
			problems.push(`Tie-breaker counts unknown event type "${tb.eventType}"`);
		}
	}

	if (pack.columns.length === 0) problems.push("Pack has no table columns");
	for (const c of pack.columns) {
		if ("eventCount" in c && !eventIds.has(c.eventCount)) problems.push(`Column "${c.abbr}" counts unknown event type "${c.eventCount}"`);
	}
	return problems;
}
