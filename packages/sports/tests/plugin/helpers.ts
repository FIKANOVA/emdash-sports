// Shared set-up for plugin tests: fictional collections and fixtures.
import type { PluginTestCollection } from "@emdash-cms/plugin-test";

export function fixturesCollection(slug: string): PluginTestCollection {
	return {
		slug,
		label: "Fixtures",
		fields: [
			{ slug: "competition", label: "Competition", type: "string" },
			{ slug: "season", label: "Season", type: "string" },
			{ slug: "group", label: "Group", type: "string" },
			{ slug: "match_status", label: "Match status", type: "string" },
			{ slug: "home_team", label: "Home team", type: "string" },
			{ slug: "away_team", label: "Away team", type: "string" },
			{ slug: "home_score", label: "Home score", type: "integer" },
			{ slug: "away_score", label: "Away score", type: "integer" },
			{ slug: "home_tries", label: "Home tries", type: "integer" },
			{ slug: "away_tries", label: "Away tries", type: "integer" },
			{ slug: "date", label: "Date", type: "string" },
			{ slug: "venue", label: "Venue", type: "string" },
			{ slug: "events", label: "Events", type: "json" },
		],
	};
}

export function teamsCollection(slug: string): PluginTestCollection {
	return { slug, label: "Clubs", fields: [{ slug: "name", label: "Name", type: "string" }] };
}

export const CLUBS = [
	{ name: "Riverside RFC" },
	{ name: "Hillcrest Hawks" },
	{ name: "Lakeside Lions" },
	{ name: "Northgate Nomads" },
];

export function result(home: string, homeScore: number, away: string, awayScore: number, extra: Record<string, unknown> = {}) {
	return {
		competition: "Fictional League",
		season: "2026",
		match_status: "ft",
		home_team: home,
		away_team: away,
		home_score: homeScore,
		away_score: awayScore,
		...extra,
	};
}

export interface TableRow {
	team: { id: string; name: string };
	played: number;
	won: number;
	points: number;
	bonus: number;
	isOverride?: boolean;
}

export interface Table {
	pack: string;
	scheme: string;
	rows: TableRow[];
	truncated: boolean;
}
