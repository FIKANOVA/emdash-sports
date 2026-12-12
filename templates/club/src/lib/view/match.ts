// view/match.ts: one match as the match card, the match hero, the timeline
// and the statistics show it. Pure functions: no Astro, no EmDash calls.

import type { SportPack } from "@matchsheet/core";

import { clubName, type Club, type ClubMap, type Fixture } from "../content";
import { STATUS_LABELS } from "../format";
import type { IconName } from "../icons";
import { kitOf, type Kit } from "../kit";
import { eventInfo, periodName, runningScores, type EventIcon, type SquadInfo } from "../sport";

type Side = "home" | "away";
const SIDES = ["home", "away"] as const;

const slugFor = (f: Fixture, side: Side) => (side === "home" ? f.home : f.away);

/** "Kestrelmoor RFC v Brackenridge", with full club names. */
export function matchTitle(f: Fixture, clubs: ClubMap): string {
	return `${clubName(clubs, f.home)} v ${clubName(clubs, f.away)}`;
}

// -- Match card -------------------------------------------------------------------

export type Outcome = "won" | "lost" | "drawn";
export const OUTCOME_WORD: Record<Outcome, string> = { won: "Won", lost: "Lost", drawn: "Drawn" };

export interface CardSide {
	side: Side;
	slug: string;
	club: Club | undefined;
	/** Short name, shown on the card. */
	name: string;
	/** Full name, for the crest and screen readers. */
	full: string;
	score: number | null;
	winner: boolean;
	loser: boolean;
}

export interface MatchCardView {
	title: string;
	/** Both scores are in and the match is live or over. */
	scored: boolean;
	/** Live, postponed, cancelled or abandoned: a badge. */
	flag: { tone: "live" | "warning"; label: string } | null;
	/** Won, lost or drawn from `homeClub`'s side, once the match is over. */
	outcome: Outcome | null;
	sides: [CardSide, CardSide];
	linkLabel: string;
}

/** A match card. `homeClub` is the club whose result the card marks. */
export function matchCard(f: Fixture, clubs: ClubMap, homeClub: string | null = null): MatchCardView {
	const scored = f.homeScore !== null && f.awayScore !== null && (f.status === "ft" || f.status === "live");
	const winner: Side | null = scored && f.homeScore !== f.awayScore ? ((f.homeScore ?? 0) > (f.awayScore ?? 0) ? "home" : "away") : null;
	const ourSide: Side | null = homeClub ? (f.home === homeClub ? "home" : f.away === homeClub ? "away" : null) : null;
	const outcome: Outcome | null = f.status === "ft" && scored && ourSide ? (winner === null ? "drawn" : winner === ourSide ? "won" : "lost") : null;
	const flagged = f.status === "live" || f.status === "postponed" || f.status === "cancelled" || f.status === "abandoned";
	const sides = SIDES.map((side) => {
		const slug = slugFor(f, side);
		return {
			side,
			slug,
			club: clubs.get(slug),
			name: clubName(clubs, slug, true),
			full: clubName(clubs, slug),
			score: side === "home" ? f.homeScore : f.awayScore,
			winner: winner === side,
			loser: winner !== null && winner !== side,
		};
	}) as [CardSide, CardSide];
	return {
		title: `${sides[0].full} v ${sides[1].full}`,
		scored,
		flag: flagged ? { tone: f.status === "live" ? "live" : "warning", label: f.status === "live" ? "Live" : (STATUS_LABELS[f.status] ?? f.status) } : null,
		outcome,
		sides,
		linkLabel: f.status === "live" ? "Follow live" : "Match centre",
	};
}

// -- Match hero -------------------------------------------------------------------

export interface HeroSide {
	side: Side;
	slug: string;
	club: Club | undefined;
	full: string;
	short: string;
	kit: Kit;
	/** CSS custom properties for the side's block (validated colours only). */
	style: string;
}

export interface MatchHeroView {
	title: string;
	scored: boolean;
	home: HeroSide;
	away: HeroSide;
	/** Under the score: "Full time", "Kick-off", "Live" and so on. */
	status: string;
	/** Show the countdown: upcoming and kick-off still ahead. */
	countdown: boolean;
	/** The home page's heading: "Live now", "Latest result" or "Next match". */
	heading: string;
	/** The home page's button to the match page. */
	detailsLabel: string;
}

export function matchHero(f: Fixture, clubs: ClubMap, now: Date): MatchHeroView {
	const side = (s: Side): HeroSide => {
		const slug = slugFor(f, s);
		const club = clubs.get(slug);
		const kit = kitOf(club);
		return {
			side: s,
			slug,
			club,
			full: clubName(clubs, slug),
			short: clubName(clubs, slug, true),
			kit,
			style: `--team:${kit.primary};--team-ink:${kit.ink}`,
		};
	};
	const home = side("home");
	const away = side("away");
	return {
		title: `${home.full} v ${away.full}`,
		scored: f.homeScore !== null && f.awayScore !== null && f.status !== "upcoming",
		home,
		away,
		status: f.status === "ft" ? "Full time" : f.status === "upcoming" ? "Kick-off" : (STATUS_LABELS[f.status] ?? f.status),
		countdown: f.status === "upcoming" && f.date !== null && f.date.getTime() > now.getTime(),
		heading: f.status === "live" ? "Live now" : f.status === "ft" ? "Latest result" : "Next match",
		detailsLabel: f.status === "ft" ? "Read the match report" : f.status === "live" ? "Follow the match" : "Match details",
	};
}

// -- Match page -------------------------------------------------------------------

/** The match page's in-page sections, in order. */
export function matchSections(f: Fixture, hasReport: boolean): Array<{ id: string; label: string }> {
	return [
		...(f.events.length > 0
			? [
					{ id: "timeline", label: "Timeline" },
					{ id: "statistics", label: "Statistics" },
				]
			: []),
		...(hasReport ? [{ id: "report", label: "Match report" }] : []),
	];
}

/** Player names in the match's events, for reading only those players. */
export function namedPlayers(f: Fixture): string[] {
	return [...new Set(f.events.map((e) => e.playerName).filter((n): n is string => n !== null))];
}

// -- Statistics -------------------------------------------------------------------

export interface StatRow {
	label: string;
	home: number;
	away: number;
	/** Bar widths, in per cent. */
	homeShare: number;
	awayShare: number;
}

export interface MatchStatsView {
	rows: StatRow[];
	homeName: string;
	awayName: string;
	/** CSS custom properties for the bars (validated colours only). */
	style: string;
}

/** Each of the pack's event types that happened, counted for both sides. */
export function matchStats(f: Fixture, clubs: ClubMap, pack: SportPack): MatchStatsView {
	const rows = pack.eventTypes
		.map((t) => ({
			label: t.label,
			home: f.events.filter((e) => e.type === t.id && e.team === "home").length,
			away: f.events.filter((e) => e.type === t.id && e.team === "away").length,
		}))
		.filter((r) => r.home + r.away > 0)
		.map((r) => {
			const total = r.home + r.away || 1;
			return { ...r, homeShare: (r.home / total) * 100, awayShare: (r.away / total) * 100 };
		});
	const homeColour = kitOf(clubs.get(f.home)).primary;
	const awayColour = kitOf(clubs.get(f.away)).primary;
	return {
		rows,
		homeName: clubName(clubs, f.home, true),
		awayName: clubName(clubs, f.away, true),
		style: `--home:${homeColour};--away:${awayColour}`,
	};
}

// -- Timeline ---------------------------------------------------------------------

type Score = { home: number; away: number };

export interface TimelineMarker {
	kind: "marker";
	label: string;
	score: Score | null;
}

export interface TimelineEvent {
	kind: "event";
	team: Side;
	label: string;
	icon: EventIcon;
	/** The icon drawn; yellow and red cards share one, their colour tells them apart. */
	iconName: IconName;
	/** "12′", or "" without a minute. */
	minute: string;
	playerName: string | null;
	/** The player, when they are in our squad. */
	player: SquadInfo | undefined;
	club: Club | undefined;
	/** The side's short name. */
	sideName: string;
	/** `--side:<colour>` when the club has a main colour. */
	style: string | undefined;
	/** The score after a scoring event; null for events worth no points. */
	score: Score | null;
}

export type TimelineRow = TimelineMarker | TimelineEvent;

const ICON: Record<EventIcon, IconName> = { try: "try", kick: "kick", goal: "goal", yellow: "card", red: "card", sub: "sub", other: "dot" };

/**
 * Events in match order, split by period: a heading before each period, a
 * "Half time" style marker between periods, and "Full time" once it is over.
 */
export function timeline(f: Fixture, clubs: ClubMap, pack: SportPack, squad: ReadonlyMap<string, SquadInfo> = new Map()): TimelineRow[] {
	const scores = runningScores(pack, f.events);
	const rows: TimelineRow[] = [];
	let current: number | null = null;
	f.events.forEach((e, index) => {
		const period = e.period ?? 1;
		if (period !== current) {
			if (current !== null) {
				const before = index > 0 ? (scores[index - 1] ?? null) : null;
				const label = pack.periods.count === 2 && current === 1 ? "Half time" : `End of ${periodName(pack, current).toLowerCase()}`;
				rows.push({ kind: "marker", label, score: before });
			}
			rows.push({ kind: "marker", label: periodName(pack, period), score: null });
			current = period;
		}
		const info = eventInfo(pack, e.type);
		const slug = slugFor(f, e.team);
		const club = clubs.get(slug);
		rows.push({
			kind: "event",
			team: e.team,
			label: info.label,
			icon: info.icon,
			iconName: ICON[info.icon],
			minute: e.minute !== null ? `${e.minute}′` : "",
			playerName: e.playerName,
			player: e.playerName ? squad.get(e.playerName) : undefined,
			club,
			sideName: clubName(clubs, slug, true),
			style: club?.primary ? `--side:${club.primary}` : undefined,
			score: info.points > 0 ? (scores[index] ?? null) : null,
		});
	});
	if (f.status === "ft" && f.events.length > 0) {
		rows.push({ kind: "marker", label: "Full time", score: scores[scores.length - 1] ?? { home: 0, away: 0 } });
	}
	return rows;
}
