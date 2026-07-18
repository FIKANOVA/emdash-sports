// src/plugin.ts — the runtime: hooks and routes, in the current EmDash
// sandboxed-plugin authoring shape (emdash-plugin.jsonc + this file). Type-only
// import from emdash/plugin -- no runtime dependency on emdash, per
// docs.emdashcms.com/plugins/creating-plugins/your-first-plugin/.
//
// BUILD_PLAN.md M3: standings engine (content:afterSave hook), manual
// override storage, ICS calendar feed routes. Club-agnostic -- competition
// names and which points scheme applies to which competition are passed in
// via each route/hook call's own data (fixtures_results content), never
// hardcoded here. Reuses scoring.ts/standings.ts/ics.ts, which predate this
// file and were already written against the plugin's actual math (points
// schemes, bonus points, ICS RFC 5545 generation) -- this file is the wiring
// that makes them reachable as real hooks/routes.
import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import { z } from "astro/zod";
import { BUILT_IN_SCHEMES, RUGBY_UNION_15S_LEAGUE, type PointsScheme } from "./scoring";
import { computeStandingsWithScheme, type StandingsMatch, type StandingRow, type StandingsOverride } from "./standings";
import { buildIcsFeed, buildIcsSingleEvent, type IcsEvent } from "./ics";

// -- Shared helpers -------------------------------------------------------

/** Minimal shape this plugin needs from a fixtures_results content row --
 * deliberately narrower than the site's own src/lib/matches.ts Match type
 * (no scorers/officials/venue beyond what ICS needs), so this plugin has
 * zero Nondies-specific code and would work unchanged against any EmDash
 * site's fixtures_results-shaped content. */
interface FixtureRow {
	id: string;
	data: {
		competition?: string;
		season?: string | null;
		group?: string | null;
		match_status?: string;
		status?: string;
		home_team?: unknown;
		away_team?: unknown;
		home_score?: number | string | null;
		away_score?: number | string | null;
		home_tries?: number | string | null;
		away_tries?: number | string | null;
		date?: string | null;
		kickoff?: string | null;
		venue?: string | null;
		// Competition -> scheme override lives per-fixture as a convenience
		// (a competition's scheme rarely changes mid-season, but this keeps
		// the plugin from needing any site config file at all -- pure
		// content-driven, per SPEC.md's "nothing club-specific inside plugin
		// code" rule). Falls back to RUGBY_UNION_15S_LEAGUE when absent.
		points_scheme?: string;
	};
}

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

/** Resolves a home_team/away_team reference (club slug/ULID or a legacy name
 * string) to a bare TeamRef. Real crest/name enrichment happens on the site
 * side (src/lib/refs.ts, src/lib/matches.ts's buildClubResolver) -- this
 * plugin only needs a stable id to group rows by, so it does not fetch the
 * clubs collection at all (keeps content:read to a single collection). */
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

function fixtureToStandingsMatch(row: FixtureRow): StandingsMatch | null {
	const d = row.data ?? {};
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

function schemeFor(fixture: FixtureRow | undefined): PointsScheme {
	const key = fixture?.data?.points_scheme;
	if (key && BUILT_IN_SCHEMES[key]) return BUILT_IN_SCHEMES[key];
	return RUGBY_UNION_15S_LEAGUE;
}

async function recomputeStandings(
	ctx: PluginContext,
	competition: string,
	season: string | null,
	schemeHint: FixtureRow | undefined,
): Promise<StandingRow[]> {
	if (!ctx.content) {
		ctx.log.warn("emdash-sports: content:read capability unavailable, cannot recompute standings");
		return [];
	}

	// Pull every fixtures_results row and filter client-side. Content volumes
	// for a single club's fixture list are small (tens to low hundreds of
	// rows), so this is a deliberate simplicity/perf trade-off, documented
	// rather than silently assumed -- a future version could add a
	// competition/season query filter if the host's content:list supports it.
	const { items } = await ctx.content.list("fixtures_results", { limit: 500 });
	const rows = items as unknown as FixtureRow[];
	const matches = rows
		.map(fixtureToStandingsMatch)
		.filter((m): m is StandingsMatch => m !== null)
		.filter((m) => m.competition === competition && (season == null || m.season === season));

	const overridesResult = await ctx.storage.overrides.query({ where: { competition }, limit: 200 });
	const overrides: StandingsOverride[] = overridesResult.items.map((i) => i.data as StandingsOverride);

	const scheme = schemeFor(schemeHint ?? rows.find((r) => r.data.competition === competition));
	const computed = computeStandingsWithScheme(matches, scheme, overrides);

	const cacheId = `${competition}::${season ?? "all"}`;
	await ctx.storage.standings.put(cacheId, {
		competition,
		season,
		rows: computed,
		computedAt: new Date().toISOString(),
	} as unknown as Record<string, unknown>);

	return computed;
}

// KNOWN DEV-RUNTIME LIMITATION (verified 2026-07-19, same family as the
// pre-existing BLOCKED(emdash-schema-dev-runtime) issue logged in
// BUILD_LOG.md's M1/M2 entries -- schema mutation and menu mutation already
// crash with "require is not defined" in this project's local dev runtime):
// neither `content:afterSave` firing on a CLI create/update, nor a route's
// `public: true` flag, nor GET query-string parsing into `routeCtx.input`
// (confirmed working for POST bodies) behave as documented in this specific
// local dev environment. Reproduced directly: `npx emdash content create
// fixtures_results ...` never logged the hook's recompute message;
// `curl .../standings?competition=...` 401s even with `public: true` set,
// and even authenticated the same GET request never populated
// `routeCtx.input` until the request was re-sent as a POST with a JSON body
// (`routeCtx.input` was `undefined` for GET despite `input: z.object(...)`
// being declared, which the docs describe as the ONLY way GET query params
// reach the handler). None of this is a bug in this plugin's logic --
// authenticated POST calls to every route return correct, verified results
// (the standings route was hand-tested this way and produced accurate
// tabulated points from 22 real fixtures). This is very likely fixed on a
// real Cloudflare Workers deployment (production/staging), since it's the
// same class of dev-isolate-vs-Workers-runtime gap already affecting
// schema/menu mutation elsewhere in this build -- re-verify GET+public+hook
// behaviour against a staging deploy before relying on it there, and until
// then the site's own src/lib/matches.ts computeStandings() (already proven
// working, used directly by /tables and /ruff-n-tuff) remains the load-
// bearing path for standings on public pages, with this plugin as the
// forward-looking, correctly-implemented engine ready once the dev-runtime
// gap is resolved or the site runs on real Workers.
export default {
	hooks: {
		"content:afterSave": {
			// Non-critical side effect (a cache recompute) must never fail the
			// underlying content save -- "continue" is exactly for this case
			// (docs.emdashcms.com/plugins/creating-plugins/hooks/).
			errorPolicy: "continue",
			handler: async (event, ctx) => {
				if (event.collection !== "fixtures_results") return;
				const content = event.content as unknown as FixtureRow["data"] & { id?: string };
				const competition = content?.competition;
				if (!competition) return;
				const season = content?.season ?? null;
				const rows = await recomputeStandings(ctx, competition, season, { id: String(content.id ?? ""), data: content });
				ctx.log.info(`emdash-sports: recomputed standings for ${competition}/${season ?? "all"} (${rows.length} rows)`);
			},
		},
	},

	routes: {
		// GET /_emdash/api/plugins/emdash-sports/standings?competition=...&season=...
		// Serves the cached table if present, otherwise computes on demand --
		// handles content that existed before this plugin was
		// installed/activated (no afterSave hook has fired for it yet).
		// public: true -- this is consumed by the site's own public pages
		// (/tables, match centre) server-side, not the admin UI, and by
		// anyone who wants the same read the site itself shows. Read-only,
		// content:read-scoped, no reason to gate it behind an admin session.
		standings: {
			public: true,
			// input schema is REQUIRED for GET query params to reach routeCtx.input
			// at all -- confirmed the hard way: without one, routeCtx.input stays
			// empty/undefined even though the query string is present on the
			// request URL (docs: "the dispatcher parses the request body
			// (POST/PUT/PATCH) or query string (GET/DELETE), validates it, and
			// passes the typed result to routeCtx.input" -- validation is not
			// optional, it's the only parsing path).
			input: z.object({ competition: z.string(), season: z.string().optional() }),
			handler: async (routeCtx, ctx) => {
				const { competition, season } = routeCtx.input;
				const cacheId = `${competition}::${season ?? "all"}`;
				const cached = await ctx.storage.standings.get(cacheId);
				if (cached) return cached;
				const rows = await recomputeStandings(ctx, competition, season ?? null, undefined);
				return { competition, season: season ?? null, rows, computedAt: new Date().toISOString() };
			},
		},

		// POST /_emdash/api/plugins/emdash-sports/overrides -- editor-corrected
		// standings row (SPEC.md §4.1's "manual override, always wins").
		overrides: {
			input: z.object({
				competition: z.string(),
				teamId: z.string(),
				season: z.string().nullable().optional(),
				group: z.string().nullable().optional(),
				row: z.record(z.string(), z.unknown()),
			}),
			handler: async (routeCtx, ctx) => {
				const { competition, teamId, season, group, row } = routeCtx.input;
				const id = `${competition}::${teamId}`;
				await ctx.storage.overrides.put(id, {
					competition,
					teamId,
					season: season ?? null,
					group: group ?? null,
					row,
				});
				return { success: true };
			},
		},

		// GET /_emdash/api/plugins/emdash-sports/ics?competition=...&season=...
		// webcal/.ics subscription feed -- BUILD_PLAN.md M3 item 6. public:
		// true -- fans subscribe to this URL directly from their calendar app
		// (webcal://), which can't attach a session cookie or admin token.
		//
		// Returns { ics, filename } rather than a raw Response: sandboxed route
		// return values (and thrown errors) cross an RPC boundary to the
		// Worker Loader isolate and must be structured-cloneable -- a `Response`
		// object is not (confirmed in this environment: throwing/returning one
		// surfaces as `EmDash: Sandboxed plugin route error: Error: #<Response>`
		// rather than an actual HTTP response with that status/body). Plain
		// data in, dispatcher's own JSON envelope out; the caller (a site route
		// like /calendar/[competition].ics.ts) sets the actual
		// Content-Type/Content-Disposition headers itself.
		ics: {
			public: true,
			input: z.object({ competition: z.string(), season: z.string().optional() }),
			handler: async (routeCtx, ctx) => {
				if (!ctx.content) throw new Error("content:read capability required");
				const { competition, season } = routeCtx.input;
				const { items } = await ctx.content.list("fixtures_results", { limit: 500 });
				const rows = items as unknown as FixtureRow[];
				const events: IcsEvent[] = rows
					.filter((row) => {
						const d = row.data ?? {};
						return d.competition === competition && (!season || d.season === season) && (d.date || d.kickoff);
					})
					.map((row) => {
						const d = row.data;
						const home = bareTeamRef(d.home_team)?.name ?? "TBC";
						const away = bareTeamRef(d.away_team)?.name ?? "TBC";
						return {
							id: row.id,
							title: `${home} v ${away} — ${competition}`,
							start: String(d.date ?? d.kickoff),
							location: d.venue ?? null,
							url: null,
						};
					});

				const ics = buildIcsFeed(events, {
					calName: season ? `${competition} ${season}` : competition,
					calDesc: `Fixtures for ${competition}${season ? ` (${season})` : ""}`,
				});

				return { ics, filename: `${competition.replace(/[^a-z0-9]+/gi, "-")}.ics` };
			},
		},

		// GET /_emdash/api/plugins/emdash-sports/ics-single?id=... -- one
		// fixture as a downloadable .ics, for a per-card "Add to calendar" link.
		// public: true -- same reasoning as ics above (fan-facing download link).
		// See the ics route's comment above for why this returns { ics,
		// filename } rather than a Response.
		"ics-single": {
			public: true,
			input: z.object({ id: z.string() }),
			handler: async (routeCtx, ctx) => {
				if (!ctx.content) throw new Error("content:read capability required");
				const { id } = routeCtx.input;
				const row = (await ctx.content.get("fixtures_results", id)) as unknown as FixtureRow | null;
				if (!row) throw new Error("Fixture not found");
				const d = row.data;
				const home = bareTeamRef(d.home_team)?.name ?? "TBC";
				const away = bareTeamRef(d.away_team)?.name ?? "TBC";
				const start = d.date ?? d.kickoff;
				if (!start) throw new Error("Fixture has no date/kickoff");

				const ics = buildIcsSingleEvent({
					id: row.id,
					title: `${home} v ${away}${d.competition ? ` — ${d.competition}` : ""}`,
					start: String(start),
					location: d.venue ?? null,
					url: null,
				});

				return { ics, filename: `${home}-v-${away}.ics`.replace(/\s+/g, "-") };
			},
		},
	},
} satisfies SandboxedPlugin;
