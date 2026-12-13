// view/squad.ts: players as the team page and the match centre show them.
// Pure functions: no Astro, no EmDash calls.

import { num, slugOf, text, type Entry } from "../content";
import type { SquadInfo } from "../sport";

export interface SquadMember {
	slug: string;
	name: string | null;
	number: number | null;
	position: string | null;
}

/** Players by squad number; players without one go last, in the order given. */
export function squadList(players: readonly Entry[]): SquadMember[] {
	return players
		.map((p) => ({ slug: slugOf(p), name: text(p.data.name), number: num(p.data.squad_number), position: text(p.data.position) }))
		.sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
}

/** Our players by name, so match events can show number and position. */
export function squadByName(players: readonly Entry[]): Map<string, SquadInfo> {
	const squad = new Map<string, SquadInfo>();
	for (const p of players) {
		const name = text(p.data.name);
		if (name) squad.set(name, { slug: slugOf(p), number: num(p.data.squad_number), position: text(p.data.position) });
	}
	return squad;
}
