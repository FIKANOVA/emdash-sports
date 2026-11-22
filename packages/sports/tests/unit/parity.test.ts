// MS-7, plugin side: the same fictional fixture rows, shaped like a real 0.1.x site's,
// give an identical table through the 0.1.x plugin pipeline (its row
// mapping plus the frozen src/standings.ts engine) and through 0.2.0
// (settings, fixtures.ts mapping and @matchsheet/core). Core's own parity
// test covers the engines; this one covers the plugin's mapping and
// override handling around them.
//
// Checked by tsconfig.parity.json, because the frozen 0.1.x files predate
// noUncheckedIndexedAccess.

import { describe, expect, it } from "vitest";
import type { ContentRow } from "../../src/content";
import { BUILT_IN_SCHEMES, RUGBY_UNION_15S_LEAGUE, type PointsScheme } from "../../src/scoring";
import { computeStandingsWithScheme, type StandingsMatch, type StandingsOverride } from "../../src/standings";
import { computeStandings } from "../../src/tables";
import { fixtureRow, siteFor } from "./helpers";

// ---- 0.1.x plugin mapping, copied verbatim from the 0.1.0 src/plugin.ts ----
function toNum(v: unknown): number | null {
	if (v === null || v === undefined || v === "") return null;
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
}
function toStatus(raw: unknown): StandingsMatch["status"] {
	const s = String(raw ?? "").toLowerCase();
	if (s === "ft" || s === "completed" || s === "full-time") return "ft";
	if (s === "live" || s === "in-play") return "live";
	if (s === "cancelled" || s === "postponed" || s === "abandoned") return "cancelled";
	return "upcoming";
}
function bareTeamRef(ref: unknown): { id: string; name: string } | null {
	if (!ref) return null;
	if (typeof ref === "string") return { id: ref, name: ref };
	if (typeof ref === "object" && ref !== null) {
		const r = ref as Record<string, unknown>;
		const id = String(r.id ?? r.slug ?? "");
		if (!id) return null;
		return { id, name: String(r.name ?? id) };
	}
	return null;
}
function oldMap(row: ContentRow): StandingsMatch | null {
	const d = row.data as Record<string, never>;
	const home = bareTeamRef(d.home_team);
	const away = bareTeamRef(d.away_team);
	if (!d.competition) return null;
	return {
		id: row.id,
		competition: d.competition,
		season: d.season ?? null,
		group: d.group ?? null,
		status: toStatus(d.match_status ?? d.status),
		home: { team: home, score: toNum(d.home_score), tries: toNum(d.home_tries) ?? undefined },
		away: { team: away, score: toNum(d.away_score), tries: toNum(d.away_tries) ?? undefined },
	};
}
function oldPipeline(rows: ContentRow[], competition: string, season: string, overrides: StandingsOverride[]) {
	const matches = rows
		.map(oldMap)
		.filter((m): m is StandingsMatch => m !== null)
		.filter((m) => m.competition === competition && m.season === season);
	const key = rows.find((r) => r.data.competition === competition)?.data.points_scheme as string | undefined;
	const scheme: PointsScheme = (key && BUILT_IN_SCHEMES[key]) || RUGBY_UNION_15S_LEAGUE;
	return computeStandingsWithScheme(matches, scheme, overrides.filter((o) => o.competition === competition));
}
// -----------------------------------------------------------------------------

const fx = (data: Record<string, unknown>) =>
	fixtureRow({ competition: "Fictional League", season: "2026", match_status: "completed", ...data });

const rows: ContentRow[] = [
	fx({ home_team: "riverside", away_team: "hillcrest", home_score: 32, away_score: 27, home_tries: 5, away_tries: 4 }),
	fx({ home_team: "lakeside", away_team: "northgate", home_score: "18", away_score: "18", home_tries: 2, away_tries: "2" }),
	fx({ home_team: "ashford", away_team: "kingsbridge", home_score: 10, away_score: 41, home_tries: 1, away_tries: 6 }),
	fx({ home_team: "hillcrest", away_team: "lakeside", home_score: 22, away_score: 15 }),
	fx({ home_team: "northgate", away_team: "riverside", home_score: 3, away_score: 9, home_tries: 0, away_tries: 0 }),
	fx({ home_team: "kingsbridge", away_team: "hillcrest", home_score: 24, away_score: 17, home_tries: 4, away_tries: 2, match_status: "ft" }),
	fx({ home_team: "ashford", away_team: "lakeside", home_score: 28, away_score: 30, home_tries: 4, away_tries: 4 }),
	fx({ home_team: "riverside", away_team: "kingsbridge", home_score: 13, away_score: 13, match_status: "full-time" }),
	fx({ home_team: "northgate", away_team: "ashford", home_score: 0, away_score: 7, home_tries: 0, away_tries: 1 }),
	fx({ home_team: { id: "lakeside", name: "Lakeside Lions" }, away_team: "riverside", home_score: 26, away_score: 20, home_tries: 4, away_tries: 3 }),
	fx({ home_team: "riverside", away_team: "ashford", home_score: null, away_score: null, match_status: "upcoming" }),
	fx({ home_team: "hillcrest", away_team: "northgate", home_score: 10, away_score: 0, match_status: "postponed" }),
	fx({ home_team: "lakeside", away_team: "kingsbridge", home_score: 5, away_score: 0, match_status: "live" }),
	fx({ home_team: "", away_team: "riverside", home_score: 50, away_score: 0 }),
	fx({ home_team: "riverside", away_team: "hillcrest", home_score: 40, away_score: 0, season: "2025" }),
	fx({ home_team: "riverside", away_team: "hillcrest", home_score: 40, away_score: 0, competition: "Other Cup" }),
	fixtureRow({ home_team: "riverside", away_team: "hillcrest", home_score: 1, away_score: 0 }),
];

const overrides: StandingsOverride[] = [
	{ competition: "Fictional League", teamId: "northgate", row: { played: 6, won: 1, drawn: 1, lost: 4, pointsFor: 40, pointsAgainst: 90, pointsDiff: -50, bonus: 1, points: 7 } },
	{ competition: "Fictional League", teamId: "westbury", row: { played: 1, won: 0, drawn: 0, lost: 1, pointsFor: 0, pointsAgainst: 10, pointsDiff: -10, bonus: 0, points: 0 } },
	{ competition: "Other Cup", teamId: "riverside", row: { played: 1, won: 1, drawn: 0, lost: 0, pointsFor: 9, pointsAgainst: 0, pointsDiff: 9, bonus: 0, points: 4 } },
];

describe("MS-7 plugin parity with emdash-sports 0.1.x", () => {
	// No teams collection: 0.1.x showed raw references as names.
	const settings = { teamsCollection: "no_teams_here" };

	it("gives an identical table without overrides", async () => {
		const before = oldPipeline(rows, "Fictional League", "2026", []);
		const { site } = await siteFor(rows, settings, {}, false);
		const after = computeStandings(site, { competition: "Fictional League", season: "2026", group: null }, []);
		expect(before.length).toBe(6);
		expect(before.some((r) => r.bonus > 0)).toBe(true);
		expect(after.rows.map(({ counts: _c, ...rest }) => ({ ...rest, team: { id: rest.team.id, name: rest.team.name } }))).toEqual(
			before.map((r) => ({ ...r, team: { id: r.team.id, name: r.team.name } })),
		);
	});

	it("gives an identical table with 0.1.x override rows", async () => {
		const before = oldPipeline(rows, "Fictional League", "2026", overrides);
		const { site } = await siteFor(rows, settings, {}, false);
		const after = computeStandings(site, { competition: "Fictional League", season: "2026", group: null }, overrides);
		const norm = <T extends { team: { id: string; name: string } }>(r: T) => ({ id: r.team.id, name: r.team.name });
		expect(after.rows.map(norm)).toEqual(before.map(norm));
		expect(after.rows.map((r) => [r.points, r.played, r.pointsDiff, r.bonus, r.isOverride ?? false])).toEqual(
			before.map((r) => [r.points, r.played, r.pointsDiff, r.bonus, r.isOverride ?? false]),
		);
	});
});
