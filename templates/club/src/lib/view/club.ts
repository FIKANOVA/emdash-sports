// view/club.ts: a club's colours as the header and club pages use them, and
// the facts under a club's name. Pure functions: no Astro, no EmDash calls.
// Colours are validated hex values (see hexColour), so these strings are
// safe in style attributes.

import { text, type Club } from "../content";
import { clubPanel, kitBackground, kitOf } from "../kit";

/**
 * Our club's colours on <html>: --club, --club-2, --on-club, the kit band,
 * and the match panel in the club's colour that the `club` theme preset uses
 * (--club-panel, --on-club-panel, --on-club-panel-muted, --club-panel-accent).
 */
export function siteStyle(home: Club | null): { style: string; themeColour: string } {
	const kit = kitOf(home);
	const p = clubPanel(kit.primary);
	return {
		style:
			`--club:${kit.primary};--club-2:${kit.secondary};--on-club:${kit.ink};--kit:${kitBackground(kit, "0.1875rem")};` +
			`--club-panel:${p.panel};--on-club-panel:${p.ink};--on-club-panel-muted:${p.muted};--club-panel-accent:${p.accent}`,
		themeColour: kit.primary,
	};
}

/** A club page's header colours: main colour, text on it, and the kit along the top. */
export function clubHeroStyle(club: Club): string {
	const kit = kitOf(club);
	return `--team:${kit.primary};--team-ink:${kit.ink};--team-kit:${kitBackground(kit, "0.375rem")}`;
}

/** Ground, founding year and colours, as far as the club has them. */
export function clubFacts(club: Club): string[] {
	const founded = text(club.entry.data.founded);
	return [club.ground, founded ? `Founded ${founded}` : null, text(club.entry.data.colours)].filter((f): f is string => Boolean(f));
}
