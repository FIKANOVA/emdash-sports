import { describe, expect, it } from "vitest";
import { competitionCanon, buildLookup } from "../../src/fixtures";
import { DEFAULT_SETTINGS, parseCompetitionPacks, readSettings, resolveCompetitionPack } from "../../src/settings";
import { settingsOf } from "./helpers";

describe("readSettings", () => {
	it("applies defaults on a fresh install", async () => {
		const config = await readSettings(settingsOf());
		expect(config.fixturesCollection).toBe(DEFAULT_SETTINGS.fixturesCollection);
		expect(config.teamsCollection).toBe(DEFAULT_SETTINGS.teamsCollection);
		expect(config.competitionsCollection).toBe(DEFAULT_SETTINGS.competitionsCollection);
		expect(config.defaultPack.id).toBe("rugby-union-15s");
		expect(config.competitionPacks).toEqual([]);
		expect(config.publishedOnly).toBe(true);
		expect(config.warnings).toEqual([]);
	});

	it("lets an admin turn publishedOnly off", async () => {
		expect((await readSettings(settingsOf({ publishedOnly: false }))).publishedOnly).toBe(false);
		expect((await readSettings(settingsOf({ publishedOnly: "false" }))).publishedOnly).toBe(false);
	});

	it("reads mapped collection names and the default pack", async () => {
		const config = await readSettings(
			settingsOf({ fixturesCollection: "matches", teamsCollection: "sides", defaultPack: "football", publishedOnly: false }),
		);
		expect(config.fixturesCollection).toBe("matches");
		expect(config.teamsCollection).toBe("sides");
		expect(config.defaultPack.id).toBe("football");
		expect(config.publishedOnly).toBe(false);
	});

	it("falls back with a warning on invalid values", async () => {
		const config = await readSettings(settingsOf({ fixturesCollection: "Bad Name!", defaultPack: "cricket" }));
		expect(config.fixturesCollection).toBe(DEFAULT_SETTINGS.fixturesCollection);
		expect(config.defaultPack.id).toBe("rugby-union-15s");
		expect(config.warnings).toHaveLength(2);
	});
});

describe("parseCompetitionPacks", () => {
	it("parses packs, optional schemes, comments and blank lines", () => {
		const { entries, warnings } = parseCompetitionPacks(
			[
				"# sport per competition",
				"Fictional League = rugby-union-15s",
				"",
				"Fictional Sevens = rugby-sevens, rugby-sevens-tournament",
				"Five-a-side Cup=football",
			].join("\n"),
		);
		expect(warnings).toEqual([]);
		expect(entries).toEqual([
			{ key: "Fictional League", packId: "rugby-union-15s", schemeId: null },
			{ key: "Fictional Sevens", packId: "rugby-sevens", schemeId: "rugby-sevens-tournament" },
			{ key: "Five-a-side Cup", packId: "football", schemeId: null },
		]);
	});

	it("reports unknown packs, unknown schemes and malformed lines", () => {
		const { entries, warnings } = parseCompetitionPacks(
			"Cup = cricket\nLeague = football, rugby-union-15s-league\nno equals sign",
		);
		expect(entries).toEqual([{ key: "League", packId: "football", schemeId: null }]);
		expect(warnings).toHaveLength(3);
		expect(warnings[0]).toMatch(/line 1: unknown sport pack "cricket"/);
		expect(warnings[1]).toMatch(/line 2: pack "football" has no points scheme/);
		expect(warnings[2]).toMatch(/line 3/);
	});

	it("ignores non-text values", () => {
		expect(parseCompetitionPacks(null)).toEqual({ entries: [], warnings: [] });
		expect(parseCompetitionPacks(42)).toEqual({ entries: [], warnings: [] });
	});
});

describe("resolveCompetitionPack", () => {
	const competitions = buildLookup([
		{ id: "comp-1", slug: "five-a-side", status: "published", data: { name: "Five-a-side Cup" } },
	]);
	const canon = competitionCanon(competitions);

	it("prefers the settings line, matched by any alias of the competition", async () => {
		const config = await readSettings(settingsOf({ competitionPacks: "five-a-side = football" }));
		const r = resolveCompetitionPack(config, canon("Five-a-side Cup"), canon, "rugby-union-15s-league");
		expect(r.pack.id).toBe("football");
		expect(r.scheme.id).toBe("football-league");
		expect(r.source).toBe("settings");
	});

	it("uses a legacy per-fixture points scheme when no line matches", async () => {
		const config = await readSettings(settingsOf());
		const r = resolveCompetitionPack(config, canon("Sevens"), canon, "rugby-sevens-tournament");
		expect(r.pack.id).toBe("rugby-sevens");
		expect(r.source).toBe("fixture-scheme");
	});

	it("falls back to the default pack and its default scheme", async () => {
		const config = await readSettings(settingsOf({ defaultPack: "football" }));
		const r = resolveCompetitionPack(config, canon("Anything"), canon, null);
		expect(r.pack.id).toBe("football");
		expect(r.source).toBe("default");
	});

	it("uses the competition's own sport field when no settings line matches", async () => {
		const config = await readSettings(settingsOf());
		const r = resolveCompetitionPack(config, canon("Sevens"), canon, null, undefined, "rugby-sevens");
		expect(r.pack.id).toBe("rugby-sevens");
		expect(r.source).toBe("competition");
	});

	it("lets a settings line override the competition's sport field", async () => {
		const config = await readSettings(settingsOf({ competitionPacks: "five-a-side = football" }));
		const r = resolveCompetitionPack(config, canon("five-a-side"), canon, null, undefined, "rugby-sevens");
		expect(r.source).toBe("settings");
		expect(r.pack.id).toBe("football");
	});

	it("ignores a sport field that names no known pack", async () => {
		const config = await readSettings(settingsOf());
		const r = resolveCompetitionPack(config, canon("Netball league"), canon, null, undefined, "netball");
		expect(r.source).toBe("default");
	});
});
