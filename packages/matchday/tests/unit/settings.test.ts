// Settings (SPEC M3, M6): defaults for a fresh site, mapped names for an
// existing one, and warnings with safe fallbacks for bad values.
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, linkFor, parseTopics, readCronSecret, readSettings } from "../../src/settings";

const reader = (values: Record<string, unknown>) => ({
	get: async (key: string) => (values[key] ?? null) as never,
	list: async () => Object.entries(values).map(([key, value]) => ({ key, value })),
});

describe("readSettings", () => {
	it("uses the defaults when nothing is saved", async () => {
		const config = await readSettings(reader({}));
		expect(config).toMatchObject({
			fixturesCollection: DEFAULT_SETTINGS.fixturesCollection,
			eventsCollection: DEFAULT_SETTINGS.eventsCollection,
			newsCollection: DEFAULT_SETTINGS.newsCollection,
			teamsCollection: DEFAULT_SETTINGS.teamsCollection,
			fixtureTopic: "competitions",
			eventTopic: "events",
			newsTopic: "news",
			preMatchHours: 24,
			resultWindowHours: 48,
			publishedOnly: true,
			warnings: [],
		});
		expect(config.topics).toEqual(["squads", "competitions", "news", "events", "store_drops", "membership_ticket_reminders"]);
	});

	it("uses the names an existing site maps", async () => {
		const config = await readSettings(
			reader({ fixturesCollection: "matches", newsCollection: "posts", teamsCollection: "opponents", publishedOnly: false }),
		);
		expect(config.fixturesCollection).toBe("matches");
		expect(config.newsCollection).toBe("posts");
		expect(config.teamsCollection).toBe("opponents");
		expect(config.publishedOnly).toBe(false);
	});

	it("falls back, with a warning, on an invalid collection slug", async () => {
		const config = await readSettings(reader({ fixturesCollection: "Fixtures; DROP" }));
		expect(config.fixturesCollection).toBe(DEFAULT_SETTINGS.fixturesCollection);
		expect(config.warnings[0]).toMatch(/fixturesCollection/);
	});

	it("checks reminder windows", async () => {
		const config = await readSettings(reader({ preMatchHours: 0, resultWindowHours: "12" }));
		expect(config.preMatchHours).toBe(24);
		expect(config.resultWindowHours).toBe(12);
		expect(config.warnings.some((w) => w.startsWith("preMatchHours"))).toBe(true);
	});

	it("warns when a reminder topic is not in the topics list", async () => {
		const config = await readSettings(reader({ topics: "first_team", fixtureTopic: "first_team" }));
		expect(config.topics).toEqual(["first_team"]);
		expect(config.fixtureTopic).toBe("first_team");
		expect(config.warnings.some((w) => w.startsWith("eventTopic"))).toBe(true);
		expect(config.warnings.some((w) => w.startsWith("fixtureTopic"))).toBe(false);
	});
});

describe("optional collections and link templates", () => {
	it("a saved empty value switches events and teams off; never saved keeps the default", async () => {
		expect((await readSettings(reader({}))).eventsCollection).toBe(DEFAULT_SETTINGS.eventsCollection);
		const off = await readSettings(reader({ eventsCollection: "", teamsCollection: " " }));
		expect(off.eventsCollection).toBeNull();
		expect(off.teamsCollection).toBeNull();
		expect(off.warnings).toEqual([]);
	});

	it("accepts https templates with {token}, and falls back to the bare code otherwise", async () => {
		const config = await readSettings(
			reader({
				confirmUrl: "https://club.example.test/confirm?token={token}",
				unsubscribeUrl: "http://evil.example.test/u?token={token}",
				preferencesUrl: "https://club.example.test/preferences",
			}),
		);
		expect(config.confirmUrl).toBe("https://club.example.test/confirm?token={token}");
		expect(config.unsubscribeUrl).toBeNull();
		expect(config.preferencesUrl).toBeNull();
		expect(config.warnings.filter((w) => /must be an https URL/.test(w))).toHaveLength(2);
		expect((await readSettings(reader({ confirmUrl: "http://localhost:4321/c/{token}" }))).confirmUrl).toBe(
			"http://localhost:4321/c/{token}",
		);
	});

	it("linkFor encodes the token", () => {
		expect(linkFor("https://club.example.test/u?token={token}", "a b")).toBe("https://club.example.test/u?token=a%20b");
		expect(linkFor(null, "abc")).toBeNull();
	});
});

describe("parseTopics", () => {
	it("accepts commas and new lines, drops duplicates and invalid ids", () => {
		const warnings: string[] = [];
		expect(parseTopics("first_team,\nacademy, first_team, Bad Topic", warnings)).toEqual(["first_team", "academy"]);
		expect(warnings).toHaveLength(1);
	});

	it("falls back to the defaults when nothing valid is left", () => {
		const warnings: string[] = [];
		expect(parseTopics("!!!", warnings)).toContain("competitions");
		expect(warnings.some((w) => /using the defaults/.test(w))).toBe(true);
	});
});

describe("readCronSecret", () => {
	it("prefers the secret setting, then the 0.1.x KV key", async () => {
		expect(await readCronSecret(reader({ cronSecret: "a".repeat(20) }), reader({}))).toBe("a".repeat(20));
		expect(await readCronSecret(reader({}), reader({ "settings:matchdayCronSecret": "b".repeat(20) }))).toBe("b".repeat(20));
		expect(await readCronSecret(reader({}), reader({}))).toBeNull();
	});
});
