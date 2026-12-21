// tables.ts: standings for one competition slice, computed by @matchsheet/core.
//
// The plugin no longer has its own scoring or table logic: it loads the
// fixtures named in settings, maps them to core matches, picks the sport
// pack for the competition and calls `computeTable`.

import { computeTable, inSlice, type StandingRow, type StandingsOverride, type TableColumn } from "@matchsheet/core";
import type { PluginContext } from "emdash/plugin";
import { listAll, listAllOptional, type ContentReader } from "./content";
import {
	buildLookup,
	competitionCanon,
	competitionLabel,
	competitionSport,
	toFixture,
	type FixtureInfo,
	type Lookup,
} from "./fixtures";
import { loadAllOverrides, overrideApplies, parseOverride } from "./overrides";
import { standingsStore } from "./storage";
import { readSettings, resolveCompetitionPack, type SportsConfig } from "./settings";

export interface SliceQuery {
	competition: string;
	season: string | null;
	group: string | null;
}

export interface StandingsResult {
	competition: string;
	competitionName: string;
	season: string | null;
	group: string | null;
	pack: string;
	scheme: string;
	packSource: "settings" | "competition" | "fixture-scheme" | "default";
	columns: TableColumn[];
	rows: StandingRow[];
	computedAt: string;
	/** True when the fixture list hit the page limit (see content.ts). */
	truncated: boolean;
	/** Settings fingerprint; a cached table is reused only while it matches. */
	configKey: string;
}

export interface SiteData {
	config: SportsConfig;
	fixtures: FixtureInfo[];
	competitions: Lookup;
	canon: (value: string) => string;
	truncated: boolean;
}

/** Load settings, fixtures and the optional teams/competitions lookups. */
export async function loadSiteData(content: ContentReader, config: SportsConfig): Promise<SiteData> {
	const publishedOnly = config.publishedOnly;
	const [fixtureRows, teamRows, competitionRows] = await Promise.all([
		listAll(content, config.fixturesCollection, { publishedOnly }),
		// Names come from these entries, so drafts are left out here as well.
		listAllOptional(content, config.teamsCollection, { publishedOnly }),
		listAllOptional(content, config.competitionsCollection, { publishedOnly }),
	]);
	const teams = buildLookup(teamRows.items);
	const competitions = buildLookup(competitionRows.items);
	const canon = competitionCanon(competitions);
	const fixtures = fixtureRows.items
		.map((row) => toFixture(row, teams, canon))
		.filter((f): f is FixtureInfo => f !== null);
	return { config, fixtures, competitions, canon, truncated: fixtureRows.truncated };
}

export function cacheId(q: SliceQuery): string {
	return [q.competition.trim().toLowerCase(), q.season ?? "*", q.group ?? "*"].join("::");
}

/** Compute a table. `overrides` are every stored override; this filters them. */
export function computeStandings(site: SiteData, query: SliceQuery, storedOverrides: readonly unknown[]): StandingsResult {
	const key = site.canon(query.competition);
	const slice = {
		competition: key,
		...(query.season !== null ? { season: query.season } : {}),
		...(query.group !== null ? { group: query.group } : {}),
	};
	const inThisSlice = site.fixtures.filter((f) => inSlice(f.match, slice));
	const legacyScheme = inThisSlice.find((f) => f.pointsScheme)?.pointsScheme ?? null;
	const { pack, scheme, source } = resolveCompetitionPack(
		site.config,
		key,
		site.canon,
		legacyScheme,
		undefined,
		competitionSport(query.competition, site.competitions),
	);

	const overrides: StandingsOverride[] = [];
	for (const raw of storedOverrides) {
		const { override } = parseOverride(raw);
		if (override && overrideApplies(override, { competition: key, season: query.season, group: query.group }, site.canon)) {
			overrides.push(override);
		}
	}

	return {
		competition: query.competition,
		competitionName: competitionLabel(query.competition, site.competitions),
		season: query.season,
		group: query.group,
		pack: pack.id,
		scheme: scheme.id,
		packSource: source,
		columns: pack.columns,
		rows: computeTable(
			pack,
			inThisSlice.map((f) => f.match),
			{ scheme, overrides },
		),
		computedAt: new Date().toISOString(),
		truncated: site.truncated,
		configKey: configKey(site.config),
	};
}

/** Settings that change a table. Settings saves fire no hook, so cached
 * tables carry this key and are recomputed when it no longer matches. */
/**
 * Bump when a release changes what a computed table contains (columns,
 * rows, pack rules), so tables cached by an older version are recomputed.
 */
export const TABLE_FORMAT = 3;

export function configKey(config: SportsConfig): string {
	return JSON.stringify([
		TABLE_FORMAT,
		config.fixturesCollection,
		config.teamsCollection,
		config.competitionsCollection,
		config.defaultPack.id,
		config.competitionPacks,
		config.publishedOnly,
	]);
}

/** Cached read: serve the stored table, or compute and store it.
 *
 * The route is public, so the slice strings come from anyone. Only tables
 * with at least one row are stored: rows come from fixtures or overrides,
 * which editors control, so the cache stays bounded by the site's content
 * however many made-up competitions are requested. */
export async function getStandings(ctx: PluginContext, query: SliceQuery): Promise<StandingsResult> {
	const id = cacheId(query);
	const config = await readSettings(ctx.settings);
	const cached = (await standingsStore(ctx.storage).get(id)) as StandingsResult | null;
	if (cached && Array.isArray(cached.rows) && cached.configKey === configKey(config)) return cached;
	if (!ctx.content) throw new Error("The content:read capability is not available.");
	const site = await loadSiteData(ctx.content, config);
	const overrides = (await loadAllOverrides(ctx.storage)).map((o) => o.data);
	const result = computeStandings(site, query, overrides);
	if (result.rows.length > 0) {
		await standingsStore(ctx.storage).put(id, result as unknown as Record<string, unknown>);
	}
	return result;
}

/** Drop every cached table. Cheap: only slices with rows are cached (see
 * getStandings), so a club has a handful. The round limit is a safety stop. */
export async function clearStandingsCache(storage: PluginContext["storage"]): Promise<number> {
	let cleared = 0;
	for (let round = 0; round < 100; round++) {
		const page = await standingsStore(storage).query({ limit: 100 });
		if (page.items.length === 0) break;
		cleared += await standingsStore(storage).deleteMany(page.items.map((i) => i.id));
		if (!page.hasMore) break;
	}
	return cleared;
}
