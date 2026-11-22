// Test helpers: fictional clubs, fixture rows and an in-memory content
// reader that pages like EmDash (at most 100 items per page, with cursors).

import type { ContentReader, ContentRow } from "../../src/content";
import { readSettings, type SettingsReader, type SportsConfig } from "../../src/settings";
import { loadSiteData, type SiteData } from "../../src/tables";

export const CLUBS = {
	riverside: "Riverside RFC",
	hillcrest: "Hillcrest Hawks",
	lakeside: "Lakeside Lions",
	northgate: "Northgate Nomads",
	ashford: "Ashford Vale",
	kingsbridge: "Kingsbridge Rovers",
} as const;

export function clubRows(): ContentRow[] {
	return Object.entries(CLUBS).map(([slug, name], i) => ({
		id: `club-${i + 1}`,
		slug,
		status: "published",
		data: { name },
	}));
}

let seq = 0;
export function fixtureRow(data: Record<string, unknown>, status = "published"): ContentRow {
	seq += 1;
	return { id: `fx-${seq}`, slug: null, status, data };
}

/** A completed match between two club slugs. */
export function result(
	home: string,
	homeScore: number,
	away: string,
	awayScore: number,
	extra: Record<string, unknown> = {},
): ContentRow {
	return fixtureRow({
		competition: "Fictional League",
		season: "2026",
		match_status: "ft",
		home_team: home,
		away_team: away,
		home_score: homeScore,
		away_score: awayScore,
		...extra,
	});
}

export interface FakeContent {
	reader: ContentReader;
	calls: Array<{ collection: string; limit?: number; cursor?: string }>;
}

/** In-memory content: unknown collections throw, like a missing collection. */
export function fakeContent(collections: Record<string, ContentRow[]>, pageMax = 100): FakeContent {
	const calls: FakeContent["calls"] = [];
	const reader = {
		async get(collection: string, id: string) {
			const rows = collections[collection];
			if (!rows) throw new Error(`Unknown collection ${collection}`);
			return toItem(collection, rows.find((r) => r.id === id) ?? null);
		},
		async list(collection: string, options: { limit?: number; cursor?: string; where?: { status?: string } } = {}) {
			calls.push({ collection, limit: options.limit, cursor: options.cursor });
			const all = collections[collection];
			if (!all) throw new Error(`Unknown collection ${collection}`);
			const rows = options.where?.status ? all.filter((r) => r.status === options.where?.status) : all;
			const limit = Math.min(options.limit ?? 50, pageMax);
			const start = options.cursor ? Number(options.cursor) : 0;
			const page = rows.slice(start, start + limit);
			const next = start + page.length;
			return {
				items: page.map((r) => toItem(collection, r)),
				hasMore: next < rows.length,
				...(next < rows.length ? { cursor: String(next) } : {}),
			};
		},
	};
	// The fake implements only get and list, the two calls the plugin makes.
	return { reader: reader as unknown as ContentReader, calls };
}

function toItem(collection: string, row: ContentRow | null) {
	if (!row) return null;
	return {
		...row,
		type: collection,
		locale: null,
		createdAt: "2026-01-01T00:00:00Z",
		updatedAt: "2026-01-01T00:00:00Z",
		publishedAt: null,
	};
}

export function settingsOf(values: Record<string, unknown> = {}): SettingsReader {
	return {
		async get<T>(key: string): Promise<T | null> {
			return key in values ? (values[key] as T) : null;
		},
	};
}

export async function siteFor(
	fixtures: ContentRow[],
	settings: Record<string, unknown> = {},
	extra: Record<string, ContentRow[]> = {},
	withTeams = true,
): Promise<{ site: SiteData; config: SportsConfig }> {
	const config = await readSettings(settingsOf(settings));
	const content = fakeContent({
		[config.fixturesCollection]: fixtures,
		...(withTeams ? { [config.teamsCollection]: clubRows() } : {}),
		...extra,
	});
	return { site: await loadSiteData(content.reader, config), config };
}
