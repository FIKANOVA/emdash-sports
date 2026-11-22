// Route behaviour: the built plugin in workerd with real D1 content and
// storage, invoked through EmDash's sandbox transport. The runtime host is
// used (not the bare createPluginTestHost) because only it can seed
// published content, and publishedOnly is on by default.
import { createPluginRuntimeTestHost, type PluginRuntimeTestHost } from "@emdash-cms/plugin-test";
import { afterEach, describe, expect, it } from "vitest";
import { CLUBS, fixturesCollection, result, teamsCollection, type Table } from "./helpers";

let host: PluginRuntimeTestHost | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

async function siteWithDefaults(fixtures: Array<Record<string, unknown>>): Promise<PluginRuntimeTestHost> {
	const h = await createPluginRuntimeTestHost();
	// Default collection names: a fresh templates/club site needs no settings.
	await h.fixtures.collection(fixturesCollection("fixtures_results"));
	await h.fixtures.collection(teamsCollection("clubs"));
	for (const data of CLUBS) await h.fixtures.content("clubs", { status: "published", data });
	for (const data of fixtures) await h.fixtures.content("fixtures_results", { status: "published", data });
	return h;
}

function invoke(name: string, input: unknown): Promise<unknown> {
	if (!host) throw new Error("No test host.");
	return host.transport.invokeRoute(name, input);
}

function stored(collection: string) {
	if (!host) throw new Error("No test host.");
	return host.inspect.storage.list(collection);
}

describe("standings route", () => {
	it("pages through more than 100 fixtures and caches the table", async () => {
		const fixtures = Array.from({ length: 120 }, (_, i) =>
			i % 2 === 0 ? result("Riverside RFC", 20, "Hillcrest Hawks", 10, { home_tries: 4 }) : result("Hillcrest Hawks", 15, "Riverside RFC", 15),
		);
		host = await siteWithDefaults(fixtures);

		const table = (await invoke("standings", { competition: "Fictional League", season: "2026" })) as Table;
		expect(table.pack).toBe("rugby-union-15s");
		expect(table.truncated).toBe(false);
		const riverside = table.rows.find((r) => r.team.id === "Riverside RFC");
		expect(riverside).toMatchObject({ played: 120, won: 60 });
		// 60 wins x 4 + 60 try bonuses + 60 draws x 2.
		expect(riverside?.points).toBe(60 * 4 + 60 + 60 * 2);

		const cached = await stored("standings");
		expect(cached).toHaveLength(1);
		expect(cached[0]?.id).toBe("fictional league::2026::*");
	});

	it("does not cache tables for slices with no fixtures (public input)", async () => {
		host = await siteWithDefaults([result("Riverside RFC", 10, "Hillcrest Hawks", 0)]);
		for (const competition of ["Made-up Cup", "Another Invented Shield"]) {
			const table = (await invoke("standings", { competition, season: "1999" })) as Table;
			expect(table.rows).toEqual([]);
		}
		expect(await stored("standings")).toHaveLength(0);
	});

	it("rejects missing input with a readable reason", async () => {
		host = await siteWithDefaults([]);
		await expect(invoke("standings", {})).rejects.toThrow(/competition is required/);
	});
});

describe("overrides route", () => {
	it("saves a scoped override, applies it, and removes it", async () => {
		host = await siteWithDefaults([result("Riverside RFC", 10, "Hillcrest Hawks", 0)]);
		const row = { played: 9, won: 9, drawn: 0, lost: 0, pointsFor: 300, pointsAgainst: 10, bonus: 9, points: 45 };

		await expect(
			invoke("overrides", { competition: "Fictional League", season: "2026", teamId: "Hillcrest Hawks", row }),
		).resolves.toEqual({ success: true, id: "Fictional League::2026::*::Hillcrest Hawks" });

		const table = (await invoke("standings", { competition: "Fictional League", season: "2026" })) as Table;
		expect(table.rows[0]).toMatchObject({ team: { id: "Hillcrest Hawks", name: "Hillcrest Hawks" }, points: 45, isOverride: true });

		await expect(
			invoke("overrides", { competition: "Fictional League", season: "2026", teamId: "Hillcrest Hawks", row: null }),
		).resolves.toEqual({ success: true, deleted: true });
		const after = (await invoke("standings", { competition: "Fictional League", season: "2026" })) as Table;
		expect(after.rows[0]?.team.id).toBe("Riverside RFC");
	});

	it("rejects an invalid row", async () => {
		host = await siteWithDefaults([]);
		await expect(
			invoke("overrides", { competition: "Fictional League", teamId: "x", row: { points: "many" } }),
		).rejects.toThrow(/whole number/);
	});
});

describe("calendar routes (JSON)", () => {
	it("returns a competition feed and a single fixture with team names", async () => {
		host = await siteWithDefaults([
			result("Riverside RFC", 0, "Hillcrest Hawks", 0, { match_status: "upcoming", date: "2026-05-02T14:00:00Z", venue: "Riverside Park" }),
		]);
		const feed = (await invoke("ics", { competition: "Fictional League" })) as { ics: string; filename: string };
		expect(feed.ics).toContain("SUMMARY:Riverside RFC v Hillcrest Hawks — Fictional League");
		expect(feed.ics).toContain("LOCATION:Riverside Park");
		expect(feed.filename).toBe("Fictional-League.ics");

		const all = (await invoke("overrides-list", {})) as { items: unknown[] };
		expect(all.items).toEqual([]);
	});
});
