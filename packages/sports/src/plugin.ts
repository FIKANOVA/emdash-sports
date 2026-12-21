// plugin.ts: the sandboxed runtime for MatchSheet Sports.
//
// Hooks keep the standings cache fresh; routes serve tables and calendar
// feeds. Scoring and tables come from @matchsheet/core (bundled at build
// time); collection names and sport packs come from plugin settings
// (settings.ts). The only capability is content:read.

import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import { pluginResponse } from "emdash/plugin";
import { BUILT_IN_PACKS } from "@matchsheet/core";
import { competitionFeed, fixtureEvent, type IcsPayload } from "./calendar";
import { listAllOptional, type ContentReader } from "./content";
import { buildLookup, competitionCanon, isRecord, toFixture } from "./fixtures";
import { overridesStore } from "./storage";
import { InputError, parseCalendar, parseId, parseSlice } from "./input";
import { parseMigrationInput, runMigration } from "./migrate";
import { loadAllOverrides, overrideId, parseOverride, parseOverrideKey } from "./overrides";
import { readSettings, type SportsConfig } from "./settings";
import { clearStandingsCache, configKey, getStandings, loadSiteData, type SliceQuery } from "./tables";

function contentOf(ctx: PluginContext): ContentReader {
	if (!ctx.content) throw new Error("The content:read capability is not available.");
	return ctx.content;
}

/** Collections whose changes can alter a table or a feed. */
function watched(config: SportsConfig): Set<string> {
	return new Set([config.fixturesCollection, config.teamsCollection, config.competitionsCollection]);
}

/** Hook body shared by every content after-hook: clear cached tables when
 * a fixture, team or competition changes. Recomputing lazily on the next
 * read keeps hooks fast and covers deletes, whose event has no data. */
async function invalidateFor(collection: string, ctx: PluginContext): Promise<void> {
	const config = await readSettings(ctx.settings);
	if (!watched(config).has(collection)) return;
	const cleared = await clearStandingsCache(ctx.storage);
	if (cleared > 0) ctx.log.info(`sports: cleared ${cleared} cached table(s) after a change in ${collection}`);
}

async function feedFor(ctx: PluginContext, slice: SliceQuery): Promise<IcsPayload> {
	const config = await readSettings(ctx.settings);
	const site = await loadSiteData(contentOf(ctx), config);
	return competitionFeed(site, slice);
}

async function singleFor(ctx: PluginContext, id: string): Promise<IcsPayload> {
	const content = contentOf(ctx);
	const config = await readSettings(ctx.settings);
	const row = await content.get(config.fixturesCollection, id);
	// A draft is "not found" to the public while publishedOnly is on, so a
	// guessed or leaked id cannot reveal an unpublished fixture.
	if (!row || (config.publishedOnly && row.status !== "published")) throw new InputError("Fixture not found.");
	const [teams, competitions] = await Promise.all([
		listAllOptional(content, config.teamsCollection, { publishedOnly: config.publishedOnly }),
		listAllOptional(content, config.competitionsCollection, { publishedOnly: config.publishedOnly }),
	]);
	const competitionLookup = buildLookup(competitions.items);
	const fixture = toFixture(
		{ id: row.id, slug: row.slug ?? null, status: row.status, data: row.data ?? {} },
		buildLookup(teams.items),
		competitionCanon(competitionLookup),
	);
	const payload = fixture ? fixtureEvent(fixture, competitionLookup) : null;
	if (!payload) throw new InputError("Fixture has no competition or no valid date.");
	return payload;
}

const afterHook = {
	errorPolicy: "continue" as const,
	handler: async (event: { collection: string }, ctx: PluginContext) => invalidateFor(event.collection, ctx),
};

const plugin: SandboxedPlugin = {
	hooks: {
		// A failed cache clear must never fail the content action itself.
		"content:afterSave": afterHook,
		"content:afterDelete": afterHook,
		"content:afterPublish": afterHook,
		"content:afterUnpublish": afterHook,
		"content:afterRestore": afterHook,
	},

	routes: {
		// GET|POST /_emdash/api/plugins/sports/standings?competition=&season=&group=
		// Public: the site's own table pages read it, and so may anyone.
		standings: {
			public: true,
			handler: async (routeCtx, ctx) => getStandings(ctx, parseSlice(routeCtx.input)),
		},

		// POST /_emdash/api/plugins/sports/overrides
		// { competition, teamId, season?, group?, teamName?, row } saves an
		// editor-entered row that replaces the computed one; `row: null`
		// removes it. Editors and above (content:edit_any).
		overrides: {
			permission: "content:edit_any",
			handler: async (routeCtx, ctx) => {
				const input = routeCtx.input;
				if (isRecord(input) && input.row === null) {
					const { key, errors } = parseOverrideKey(input);
					if (!key) throw new InputError(errors.join(" "));
					const deleted = await overridesStore(ctx.storage).delete(overrideId(key));
					await clearStandingsCache(ctx.storage);
					return { success: true, deleted };
				}
				const { override, errors } = parseOverride(input);
				if (!override) throw new InputError(errors.join(" "));
				const id = overrideId(override);
				await overridesStore(ctx.storage).put(id, override);
				await clearStandingsCache(ctx.storage);
				return { success: true, id };
			},
		},

		// GET /_emdash/api/plugins/sports/overrides-list: every stored override.
		"overrides-list": {
			permission: "content:read_drafts",
			handler: async (_routeCtx, ctx) => ({ items: await loadAllOverrides(ctx.storage) }),
		},

		// GET|POST /_emdash/api/plugins/sports/ics?competition=&season=&group=
		// Returns { ics, filename } as JSON (0.1.x contract) for site routes
		// that set their own headers. Fans' calendar apps should use `calendar`.
		ics: {
			public: true,
			handler: async (routeCtx, ctx) => feedFor(ctx, parseSlice(routeCtx.input)),
		},

		// GET|POST /_emdash/api/plugins/sports/ics-single?id=: one fixture, JSON.
		"ics-single": {
			public: true,
			handler: async (routeCtx, ctx) => singleFor(ctx, parseId(routeCtx.input)),
		},

		// GET /_emdash/api/plugins/sports/calendar?competition=&season=&group=
		// GET /_emdash/api/plugins/sports/calendar?id=
		// A real text/calendar response, so the URL works as a webcal://
		// subscription or an "Add to calendar" link without site code.
		calendar: {
			public: true,
			methods: ["GET"],
			request: { body: "none" },
			response: "raw",
			cacheControl: "public, max-age=900",
			handler: async (routeCtx, ctx) => {
				try {
					const target = parseCalendar(routeCtx.input);
					const payload = "id" in target ? await singleFor(ctx, target.id) : await feedFor(ctx, target.slice);
					return pluginResponse({
						status: 200,
						headers: {
							"content-type": "text/calendar; charset=utf-8",
							"content-disposition": `inline; filename="${payload.filename}"`,
						},
						body: { kind: "text", value: payload.ics },
					});
				} catch (error) {
					if (!(error instanceof InputError)) throw error;
					return pluginResponse({
						status: error.message === "Fixture not found." ? 404 : 400,
						headers: { "content-type": "text/plain; charset=utf-8" },
						body: { kind: "text", value: error.message },
					});
				}
			},
		},

		// POST /_emdash/api/plugins/sports/migrate { overrides?, dryRun? }
		// One-off upgrade from 0.1.x storage; safe to repeat. Admins only.
		migrate: {
			permission: "plugins:manage",
			handler: async (routeCtx, ctx) => {
				const { input, errors } = parseMigrationInput(routeCtx.input);
				if (!input) throw new InputError(errors.join(" "));
				return runMigration(ctx, input);
			},
		},

		// GET /_emdash/api/plugins/sports/config: the settings as the plugin
		// reads them, with defaults applied and any warnings.
		config: {
			permission: "plugins:read",
			handler: async (_routeCtx, ctx) => {
				const config = await readSettings(ctx.settings);
				return {
					fixturesCollection: config.fixturesCollection,
					teamsCollection: config.teamsCollection,
					competitionsCollection: config.competitionsCollection,
					defaultPack: config.defaultPack.id,
					competitionPacks: config.competitionPacks,
					publishedOnly: config.publishedOnly,
					availablePacks: Object.values(BUILT_IN_PACKS).map((p) => ({
						id: p.id,
						label: p.label,
						schemes: p.pointsSchemes.map((s) => ({ id: s.id, label: s.label })),
					})),
					warnings: config.warnings,
					configKey: configKey(config),
				};
			},
		},
	},
};

export default plugin;
