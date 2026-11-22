// standings.ts: league tables from the MatchSheet Sports plugin.
//
// The plugin computes tables (sport pack, bonus points, tie-breakers,
// manual overrides) and caches them in its own storage. Pages call its public
// `standings` route in-process through EmDash's handler on Astro.locals, so
// there is no HTTP round trip and no second copy of the rules in site code.

export interface StandingsColumn {
	abbr: string;
	label: string;
	field?: string;
	eventCount?: string;
}

export interface StandingsRow {
	team: { id: string; name: string; slug: string | null; logo: string | null };
	played: number;
	won: number;
	drawn: number;
	lost: number;
	pointsFor: number;
	pointsAgainst: number;
	pointsDiff: number;
	bonus: number;
	points: number;
	counts: Record<string, number>;
	isOverride?: boolean;
}

export interface Standings {
	competition: string;
	competitionName: string;
	season: string | null;
	pack: string;
	scheme: string;
	columns: StandingsColumn[];
	rows: StandingsRow[];
	computedAt: string;
	truncated: boolean;
}

export type StandingsResult = { ok: true; table: Standings } | { ok: false; message: string };

interface PublicPluginRoutes {
	handlePublicPluginApiRoute?: (
		pluginId: string,
		method: string,
		path: string,
		request: Request,
	) => Promise<{ success: boolean; data?: unknown; error?: { message: string } }>;
}

/** The sports plugin's id, as registered in astro.config (sandboxed: [sports]). */
export const SPORTS_PLUGIN_ID = "sports";

export function sportsRouteUrl(origin: URL, route: string, params: Record<string, string | null | undefined>): URL {
	const url = new URL(`/_emdash/api/plugins/${SPORTS_PLUGIN_ID}/${route}`, origin);
	for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
	return url;
}

function isStandings(value: unknown): value is Standings {
	if (typeof value !== "object" || value === null) return false;
	const v = value as Record<string, unknown>;
	return Array.isArray(v.rows) && Array.isArray(v.columns);
}

/**
 * Read one table. `locals` is Astro.locals; EmDash's middleware puts the
 * public plugin route handler there on every public page.
 */
export async function loadStandings(
	locals: unknown,
	origin: URL,
	query: { competition: string; season?: string | null; group?: string | null },
): Promise<StandingsResult> {
	const emdash = (locals as { emdash?: PublicPluginRoutes } | null)?.emdash;
	const handler = emdash?.handlePublicPluginApiRoute;
	if (!handler) return { ok: false, message: "The table is not available right now." };
	const url = sportsRouteUrl(origin, "standings", query);
	try {
		const result = await handler(SPORTS_PLUGIN_ID, "GET", "standings", new Request(url));
		if (!result.success) {
			return { ok: false, message: result.error?.message ?? "The table could not be computed." };
		}
		// Plugin routes may wrap their value in { data }.
		const data = result.data;
		const table = isStandings(data) ? data : isStandings((data as { data?: unknown })?.data) ? (data as { data: Standings }).data : null;
		return table ? { ok: true, table } : { ok: false, message: "The table came back in an unexpected shape." };
	} catch (error) {
		console.error("[matchsheet] standings failed:", error);
		return { ok: false, message: "The table is not available right now." };
	}
}

/** Value for one column of a row. */
export function cell(row: StandingsRow, column: StandingsColumn): number | string {
	if (column.eventCount) return row.counts?.[column.eventCount] ?? 0;
	const field = column.field as keyof StandingsRow | undefined;
	const value = field ? row[field] : undefined;
	if (typeof value === "number") return field === "pointsDiff" && value > 0 ? `+${value}` : value;
	return "";
}
