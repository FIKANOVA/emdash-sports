// settings.ts: the plugin's configuration, read from ctx.settings (SPEC M3).
//
// This is the ONLY module that may name a site collection. Every other
// module receives collection names from `readSettings()`. MS-10 is checked
// by tests/unit/collection-names.test.ts, which greps both the sources and
// the built bundle for these default names.

import { BUILT_IN_PACKS, findScheme, getPack, type PointsScheme, type SportPack } from "@matchsheet/core";

/** Defaults used when a setting has never been saved. A site created from
 * templates/club uses these names, so it needs no mapping. */
export const DEFAULT_SETTINGS = {
	fixturesCollection: "fixtures_results",
	teamsCollection: "clubs",
	competitionsCollection: "competitions",
	defaultPack: "rugby-union-15s",
	competitionPacks: "",
	// On by default: the standings, ics and calendar routes are public, so
	// drafts stay out unless an admin opts in.
	publishedOnly: true,
} as const;

/** Setting keys, as declared in emdash-plugin.jsonc `admin.settingsSchema`. */
export type SettingKey = keyof typeof DEFAULT_SETTINGS;

export interface CompetitionPackEntry {
	/** Competition id, slug or name as typed by the admin. */
	key: string;
	packId: string;
	schemeId: string | null;
}

export interface SportsConfig {
	fixturesCollection: string;
	teamsCollection: string;
	competitionsCollection: string;
	defaultPack: SportPack;
	competitionPacks: CompetitionPackEntry[];
	publishedOnly: boolean;
	/** Problems found while reading settings; the config still works with fallbacks. */
	warnings: string[];
}

/** Minimal settings reader, so this module can be tested without EmDash. */
export interface SettingsReader {
	get<T>(key: string): Promise<T | null>;
}

const COLLECTION_SLUG = /^[a-z][a-z0-9_]{0,63}$/;

function readCollection(raw: unknown, fallback: string, label: string, warnings: string[]): string {
	if (raw === null || raw === undefined || raw === "") return fallback;
	if (typeof raw === "string" && COLLECTION_SLUG.test(raw.trim())) return raw.trim();
	warnings.push(`${label}: "${String(raw)}" is not a valid collection slug; using "${fallback}".`);
	return fallback;
}

function readBoolean(raw: unknown, fallback: boolean): boolean {
	if (raw === true || raw === "true") return true;
	if (raw === false || raw === "false") return false;
	return fallback;
}

/**
 * Parse the `competitionPacks` setting. One competition per line:
 *
 *     Fictional League = rugby-union-15s
 *     Fictional Sevens = rugby-sevens, rugby-sevens-tournament
 *     Five-a-side Cup = football
 *
 * The left side is a competition id, slug or name (matched without regard
 * to case). The right side is a sport-pack id and, optionally after a comma,
 * a points-scheme id from that pack. Blank lines and lines starting with #
 * are ignored. Unknown packs or schemes are reported as warnings and the
 * line is dropped or falls back to the pack's default scheme.
 */
export function parseCompetitionPacks(
	text: unknown,
	packs: Readonly<Record<string, SportPack>> = BUILT_IN_PACKS,
): { entries: CompetitionPackEntry[]; warnings: string[] } {
	const entries: CompetitionPackEntry[] = [];
	const warnings: string[] = [];
	if (typeof text !== "string" || text.trim() === "") return { entries, warnings };

	text.split(/\r?\n/).forEach((rawLine, index) => {
		const line = rawLine.trim();
		if (line === "" || line.startsWith("#")) return;
		const at = `competitionPacks line ${index + 1}`;
		const eq = line.lastIndexOf("=");
		if (eq <= 0) {
			warnings.push(`${at}: expected "Competition = pack-id", got "${line}".`);
			return;
		}
		const key = line.slice(0, eq).trim();
		const [packPart = "", schemePart = ""] = line
			.slice(eq + 1)
			.split(",")
			.map((s) => s.trim());
		const pack = getPack(packPart, packs);
		if (!key || !pack) {
			warnings.push(`${at}: unknown sport pack "${packPart}". Known packs: ${Object.keys(packs).join(", ")}.`);
			return;
		}
		let schemeId: string | null = schemePart || null;
		if (schemeId && !pack.pointsSchemes.some((s) => s.id === schemeId)) {
			warnings.push(`${at}: pack "${pack.id}" has no points scheme "${schemeId}"; using "${pack.defaultSchemeId}".`);
			schemeId = null;
		}
		entries.push({ key, packId: pack.id, schemeId });
	});
	return { entries, warnings };
}

/** Read every setting, applying defaults so a fresh install works unconfigured. */
export async function readSettings(
	settings: SettingsReader,
	packs: Readonly<Record<string, SportPack>> = BUILT_IN_PACKS,
): Promise<SportsConfig> {
	const warnings: string[] = [];
	const [fixtures, teams, competitions, defaultPackId, competitionPacks, publishedOnly] = await Promise.all([
		settings.get<unknown>("fixturesCollection"),
		settings.get<unknown>("teamsCollection"),
		settings.get<unknown>("competitionsCollection"),
		settings.get<unknown>("defaultPack"),
		settings.get<unknown>("competitionPacks"),
		settings.get<unknown>("publishedOnly"),
	]);

	let defaultPack = getPack(DEFAULT_SETTINGS.defaultPack, packs);
	if (typeof defaultPackId === "string" && defaultPackId !== "") {
		const chosen = getPack(defaultPackId, packs);
		if (chosen) defaultPack = chosen;
		else warnings.push(`defaultPack: unknown sport pack "${defaultPackId}"; using "${DEFAULT_SETTINGS.defaultPack}".`);
	}
	if (!defaultPack) throw new Error(`Built-in sport pack "${DEFAULT_SETTINGS.defaultPack}" is missing.`);

	const parsed = parseCompetitionPacks(competitionPacks, packs);
	warnings.push(...parsed.warnings);

	return {
		fixturesCollection: readCollection(fixtures, DEFAULT_SETTINGS.fixturesCollection, "fixturesCollection", warnings),
		teamsCollection: readCollection(teams, DEFAULT_SETTINGS.teamsCollection, "teamsCollection", warnings),
		competitionsCollection: readCollection(
			competitions,
			DEFAULT_SETTINGS.competitionsCollection,
			"competitionsCollection",
			warnings,
		),
		defaultPack,
		competitionPacks: parsed.entries,
		publishedOnly: readBoolean(publishedOnly, DEFAULT_SETTINGS.publishedOnly),
		warnings,
	};
}

export interface ResolvedPack {
	pack: SportPack;
	scheme: PointsScheme;
	/** Where the choice came from, for the `config` route and debugging. */
	source: "settings" | "competition" | "fixture-scheme" | "default";
}

/**
 * Choose the sport pack and points scheme for one competition.
 *
 * 1. A `competitionPacks` line whose key canonicalises to this competition.
 * 2. A legacy per-fixture `points_scheme` value (0.1.x sites), looked up
 *    across all packs with `findScheme`.
 * 3. The `defaultPack` setting with its default scheme.
 *
 * `canon` maps any competition id, slug or name to one canonical key, so a
 * line may name the competition however the admin knows it.
 */
export function resolveCompetitionPack(
	config: SportsConfig,
	competitionKey: string,
	canon: (value: string) => string,
	legacySchemeId: string | null,
	packs: Readonly<Record<string, SportPack>> = BUILT_IN_PACKS,
	competitionSportId: string | null = null,
): ResolvedPack {
	const entry = config.competitionPacks.find((e) => canon(e.key) === competitionKey);
	if (entry) {
		const pack = getPack(entry.packId, packs);
		if (pack) {
			const scheme =
				pack.pointsSchemes.find((s) => s.id === (entry.schemeId ?? pack.defaultSchemeId)) ?? pack.pointsSchemes[0];
			if (scheme) return { pack, scheme, source: "settings" };
		}
	}
	// The competition entry's own `sport` field, when it names a known pack.
	if (competitionSportId) {
		const pack = getPack(competitionSportId, packs);
		const scheme = pack?.pointsSchemes.find((s) => s.id === pack.defaultSchemeId) ?? pack?.pointsSchemes[0];
		if (pack && scheme) return { pack, scheme, source: "competition" };
	}
	if (legacySchemeId) {
		const found = findScheme(legacySchemeId, packs);
		if (found) return { pack: found.pack, scheme: found.scheme, source: "fixture-scheme" };
	}
	const pack = config.defaultPack;
	const scheme = pack.pointsSchemes.find((s) => s.id === pack.defaultSchemeId) ?? pack.pointsSchemes[0];
	if (!scheme) throw new Error(`Sport pack "${pack.id}" has no points scheme.`);
	return { pack, scheme, source: "default" };
}
