// view/table.ts: league and pool tables, a club's standing, top scorers.
// Pure functions: no Astro, no EmDash calls.

import type { SportPack } from "@matchsheet/core";

import type { Club, ClubMap, Fixture } from "../content";
import { formFor, type FormResult } from "../form";
import { mainScoringEvent, topScorers } from "../sport";
import { cell, type StandingsColumn, type StandingsResult, type StandingsRow } from "../standings";
import { zoneColour, zoneFor, type Zone } from "../zones";

// -- Standings table --------------------------------------------------------------

/** Columns the home page's compact table keeps. */
const KEEP_COMPACT = new Set(["played", "pointsDiff", "points"]);
/** Hidden on phones so the table fits 360px without scrolling sideways. */
const PHONE_HIDDEN = new Set(["pointsFor", "pointsAgainst"]);

export interface TableColumn {
	abbr: string;
	label: string;
	className: string | undefined;
	column: StandingsColumn;
}

export interface TableRow {
	position: number;
	zone: Zone | null;
	/** `--zone-color:…` for a zoned row. */
	style: string | undefined;
	ours: boolean;
	club: Club | undefined;
	/** The plugin's name for the team, when the club is not in our collection. */
	teamName: string;
	cells: Array<{ value: number | string; className: string | undefined }>;
	form: FormResult[];
}

export interface StandingsView {
	columns: TableColumn[];
	showForm: boolean;
	rows: TableRow[];
}

function columnClass(c: StandingsColumn): string | undefined {
	return (
		[c.eventCount || (c.field && PHONE_HIDDEN.has(c.field)) ? "col-wide" : null, c.field === "points" ? "col-pts" : null]
			.filter(Boolean)
			.join(" ") || undefined
	);
}

/**
 * A table's columns and rows. With `fixtures` (earliest first), each row gets
 * its last five results; `compact` keeps played, difference and points.
 */
export function standingsView(
	result: StandingsResult,
	options: {
		clubs: ClubMap;
		homeClub?: string | null;
		compact?: boolean;
		zones?: readonly Zone[];
		fixtures?: readonly Fixture[];
		pool?: string | null;
	},
): StandingsView {
	const { clubs, homeClub = null, compact = false, zones = [], fixtures, pool = null } = options;
	if (!result.ok) return { columns: [], showForm: false, rows: [] };
	const { table } = result;
	const columns = table.columns
		.filter((c) => !compact || (c.field !== undefined && KEEP_COMPACT.has(c.field)))
		.map((c) => ({ abbr: c.abbr, label: c.label, className: columnClass(c), column: c }));
	const showForm = !compact && fixtures !== undefined;
	const rows = table.rows.map((row, i) => {
		const slug = row.team.slug ?? row.team.id;
		const zone = zoneFor(zones, i + 1);
		return {
			position: i + 1,
			zone,
			style: zone ? `--zone-color:${zoneColour(zone.tone)}` : undefined,
			ours: homeClub !== null && (row.team.slug === homeClub || row.team.id === homeClub),
			club: clubs.get(slug),
			teamName: row.team.name,
			cells: columns.map((c) => ({ value: cell(row, c.column), className: c.className })),
			form: showForm && fixtures ? formFor(fixtures, slug, { competition: table.competition, season: table.season, pool }) : [],
		};
	});
	return { columns, showForm, rows };
}

/** The line under a competition's tables: the column key, corrections, when it was worked out. */
export interface TableNote {
	key: string | null;
	corrected: boolean;
	computedAt: string;
	/** "13 Dec 2026, 09:15", in UTC. */
	updated: string;
}

export function tableNote(results: readonly StandingsResult[]): TableNote | null {
	const first = results.find((r) => r.ok);
	if (!first?.ok) return null;
	const table = first.table;
	return {
		key: table.columns.map((c) => `${c.abbr} ${c.label.toLowerCase()}`).join(", ") || null,
		corrected: results.some((r) => r.ok && r.table.rows.some((row) => row.isOverride)),
		computedAt: table.computedAt,
		updated: new Date(table.computedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }),
	};
}

// -- Top scorers ------------------------------------------------------------------

export interface TopScorersView {
	heading: string;
	rows: Array<{ name: string; club: string; count: number }>;
}

/** Leading scorers of the pack's main scoring event; says "our" when every name is ours. */
export function topScorersPanel(pack: SportPack, fixtures: readonly Fixture[], homeClub: string | null): TopScorersView {
	const main = mainScoringEvent(pack);
	const rows = topScorers(pack, fixtures);
	// Sites often record names only for their own players; say so in the heading.
	const onlyOurs = rows.length > 0 && rows.every((r) => r.club === homeClub);
	const what = main ? main.label.toLowerCase() : "score";
	return { heading: onlyOurs ? `Our top ${what} scorers` : `Top ${what} scorers`, rows };
}

// -- A club's standing ------------------------------------------------------------

export interface Standing {
	position: number;
	of: number;
	row: StandingsRow;
	zone: Zone | null;
}

/** Where one club sits in a table, or null when it is not in it. */
export function standingOf(result: StandingsResult, club: string, zones: readonly Zone[]): Standing | null {
	if (!result.ok) return null;
	const rows = result.table.rows;
	const index = rows.findIndex((r) => r.team.slug === club || r.team.id === club);
	const row = index < 0 ? undefined : rows[index];
	if (!row) return null;
	return { position: index + 1, of: rows.length, row, zone: zoneFor(zones, index + 1) };
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st … */
export function ordinal(n: number): string {
	const s = ["th", "st", "nd", "rd"];
	const v = n % 100;
	return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** A standing card's figures, labelled. */
export function recordStats(record: {
	played: number;
	won: number;
	drawn: number;
	lost: number;
	pointsDiff: number;
	points: number;
}): Array<readonly [string, number | string]> {
	return [
		["Played", record.played],
		["Won", record.won],
		["Drawn", record.drawn],
		["Lost", record.lost],
		["Difference", record.pointsDiff > 0 ? `+${record.pointsDiff}` : record.pointsDiff],
		["Points", record.points],
	];
}
