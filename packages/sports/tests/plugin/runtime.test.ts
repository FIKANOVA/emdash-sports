// Runtime host: real EmDash content actions, settings, route policy and
// hooks around the built plugin.
import { createPluginRuntimeTestHost, type PluginRuntimeTestHost } from "@emdash-cms/plugin-test";
import { afterEach, describe, expect, it } from "vitest";
import { fixturesCollection, result, teamsCollection, type Table } from "./helpers";

let host: PluginRuntimeTestHost | undefined;

afterEach(async () => {
	await host?.dispose();
	host = undefined;
});

const row = { played: 6, won: 5, drawn: 1, lost: 0, pointsFor: 140, pointsAgainst: 60, pointsDiff: 80, bonus: 4, points: 26 };

describe("settings (SPEC M3)", () => {
	it("reads mapped collection names and a per-competition sport pack", async () => {
		host = await createPluginRuntimeTestHost();
		await host.fixtures.collection(fixturesCollection("matches"));
		await host.fixtures.collection(teamsCollection("sides"));
		await host.fixtures.content("sides", { slug: "riverside", status: "published", data: { name: "Riverside RFC" } });
		await host.fixtures.content("sides", { slug: "hillcrest", status: "published", data: { name: "Hillcrest Hawks" } });
		await host.fixtures.content("matches", { status: "published", data: result("riverside", 3, "hillcrest", 1, { competition: "Five-a-side Cup" }) });

		// Through the generated settings API, as an admin or script would.
		const saved = await host.actions.plugin.updateSettings({
			fixturesCollection: "matches",
			teamsCollection: "sides",
			competitionPacks: "Five-a-side Cup = football",
		});
		expect(saved).toMatchObject({ success: true });

		const table = (await host.transport.invokeRoute("standings", { competition: "Five-a-side Cup" })) as Table;
		expect(table.pack).toBe("football");
		expect(table.rows.find((r) => r.team.id === "riverside")).toMatchObject({
			team: { name: "Riverside RFC" },
			won: 1,
			points: 3,
			bonus: 0,
		});

		const config = (await host.transport.invokeRoute("config", {})) as { fixturesCollection: string; warnings: string[] };
		expect(config.fixturesCollection).toBe("matches");
		expect(config.warnings).toEqual([]);
	});
});

describe("cache invalidation hooks", () => {
	it("clears cached tables when a fixture is saved through EmDash", async () => {
		host = await createPluginRuntimeTestHost();
		await host.fixtures.collection(fixturesCollection("fixtures_results"));
		await host.fixtures.content("fixtures_results", { status: "published", data: result("riverside", 10, "hillcrest", 0) });

		const before = (await host.transport.invokeRoute("standings", { competition: "Fictional League" })) as Table;
		expect(before.rows.find((r) => r.team.id === "riverside")?.played).toBe(1);
		expect(await host.inspect.storage.list("standings")).toHaveLength(1);

		const created = await host.actions.content.create("fixtures_results", {
			status: "published",
			// Publishing through EmDash needs a slug on a routable collection.
			slug: "hillcrest-v-riverside",
			data: result("hillcrest", 5, "riverside", 0),
		});
		expect(created).toMatchObject({ success: true });
		await host.waitForDeferredTasks();
		expect(await host.inspect.storage.list("standings")).toHaveLength(0);

		const after = (await host.transport.invokeRoute("standings", { competition: "Fictional League" })) as Table;
		expect(after.rows.find((r) => r.team.id === "riverside")?.played).toBe(2);
	});
});

describe("calendar route (text/calendar)", () => {
	it("serves a subscribable feed publicly, and 400 for bad input", async () => {
		host = await createPluginRuntimeTestHost();
		await host.fixtures.collection(fixturesCollection("fixtures_results"));
		await host.fixtures.content("fixtures_results", {
			status: "published",
			data: result("riverside", 0, "hillcrest", 0, { match_status: "upcoming", date: "2026-05-02T14:00:00Z" }),
		});
		const base = "https://plugin.test/_emdash/api/plugins/sports/calendar";

		const res = await host.actions.routes.request("calendar", {
			method: "GET",
			url: `${base}?competition=Fictional%20League&season=2026`,
		});
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toMatch(/^text\/calendar/);
		const body = await res.text();
		expect(body).toMatch(/^BEGIN:VCALENDAR/);
		expect(body).toContain("SUMMARY:riverside v hillcrest — Fictional League");

		const bad = await host.actions.routes.request("calendar", { method: "GET", url: base });
		expect(bad.status).toBe(400);
	});
});

describe("drafts on public routes (publishedOnly, on by default)", () => {
	it("hides a draft fixture from tables, feeds and the single-fixture calendar", async () => {
		host = await createPluginRuntimeTestHost();
		await host.fixtures.collection(fixturesCollection("fixtures_results"));
		await host.fixtures.content("fixtures_results", {
			status: "published",
			data: result("riverside", 10, "hillcrest", 0, { date: "2026-05-02T14:00:00Z" }),
		});
		const draft = await host.fixtures.content("fixtures_results", {
			data: result("lakeside", 0, "northgate", 0, { match_status: "upcoming", date: "2026-05-09T14:00:00Z" }),
		});
		expect(draft.status).not.toBe("published");
		const base = "https://plugin.test/_emdash/api/plugins/sports/calendar";

		const table = (await host.transport.invokeRoute("standings", { competition: "Fictional League" })) as Table;
		expect(table.rows.map((r) => r.team.id).sort()).toEqual(["hillcrest", "riverside"]);

		const feed = (await host.transport.invokeRoute("ics", { competition: "Fictional League" })) as { ics: string };
		expect(feed.ics).not.toContain("lakeside");

		await expect(host.transport.invokeRoute("ics-single", { id: draft.id })).rejects.toThrow(/Fixture not found/);
		const single = await host.actions.routes.request("calendar", { method: "GET", url: `${base}?id=${draft.id}` });
		expect(single.status).toBe(404);

		// An admin who opts in sees drafts.
		await host.actions.plugin.updateSettings({ publishedOnly: false });
		const opened = await host.actions.routes.request("calendar", { method: "GET", url: `${base}?id=${draft.id}` });
		expect(opened.status).toBe(200);
		expect(await opened.text()).toContain("lakeside v northgate");
	});
});

describe("draft teams and competitions on public routes", () => {
	it("never shows the name of a draft team or competition", async () => {
		host = await createPluginRuntimeTestHost();
		await host.fixtures.collection(fixturesCollection("fixtures_results"));
		await host.fixtures.collection(teamsCollection("clubs"));
		await host.fixtures.collection(teamsCollection("competitions"));
		await host.fixtures.content("clubs", { slug: "riverside", status: "published", data: { name: "Riverside RFC" } });
		await host.fixtures.content("clubs", { slug: "new-side", data: { name: "Unannounced Merger RFC" } });
		await host.fixtures.content("competitions", { slug: "secret-cup", data: { name: "Unannounced Sponsor Cup" } });
		const fixture = await host.fixtures.content("fixtures_results", {
			status: "published",
			data: result("riverside", 10, "new-side", 0, { competition: "secret-cup", date: "2026-05-02T14:00:00Z" }),
		});
		const readAll = async () =>
			JSON.stringify([
				await host?.transport.invokeRoute("standings", { competition: "secret-cup" }),
				await host?.transport.invokeRoute("ics", { competition: "secret-cup" }),
				await host?.transport.invokeRoute("ics-single", { id: fixture.id }),
			]);

		const hidden = await readAll();
		expect(hidden).toContain("Riverside RFC");
		expect(hidden).not.toContain("Unannounced");

		// An admin who opts in sees drafts.
		await host.actions.plugin.updateSettings({ publishedOnly: false });
		const opened = await readAll();
		expect(opened).toContain("Unannounced Merger RFC");
		expect(opened).toContain("Unannounced Sponsor Cup");
	});
});

describe("route permissions", () => {
	it("keeps migrate and overrides private", async () => {
		host = await createPluginRuntimeTestHost();
		const anonymous = await host.actions.routes.request("migrate", { method: "POST", body: {} });
		expect([401, 403]).toContain(anonymous.status);

		const contributor = await host.fixtures.user({ email: "contributor@example.test", role: "contributor" });
		const denied = await host.actions.routes.request("overrides", {
			method: "POST",
			user: contributor,
			headers: { "X-EmDash-Request": "1" },
			body: { competition: "Fictional League", teamId: "x", row },
		});
		expect(denied.status).toBe(403);
	});
});

describe("migrate route (SPEC open question 8)", () => {
	it("re-keys 0.1.x overrides, imports exported rows, clears the cache, and is idempotent", async () => {
		host = await createPluginRuntimeTestHost();
		// A 0.1.x record under the old id `${competition}::${teamId}`.
		await host.fixtures.plugin.storage("overrides", "Fictional League::lakeside", {
			competition: "Fictional League",
			teamId: "lakeside",
			season: null,
			group: null,
			row,
		});
		await host.fixtures.plugin.storage("overrides", "broken", { teamId: 1 });
		await host.fixtures.plugin.storage("standings", "Fictional League::all", { competition: "Fictional League", rows: [] });

		// Rows exported from an install under the old plugin id, as `{ id, data }` with JSON text.
		const exported = [
			{
				id: "Fictional League::northgate",
				data: JSON.stringify({ competition: "Fictional League", teamId: "northgate", season: "2026", row }),
			},
			{ competition: "Fictional League", teamId: "lakeside", row },
			{ competition: "Fictional League", teamId: "nobody", row: { points: "x" } },
		];

		const admin = await host.fixtures.user({ email: "admin@example.test", role: "admin" });
		const dry = (await host.transport.invokeRoute("migrate", { overrides: exported, dryRun: true })) as Record<string, unknown>;
		expect(dry).toMatchObject({ dryRun: true, rekeyed: 1, imported: 1, skippedExisting: 1, cacheCleared: 0 });
		expect(await host.inspect.storage.get("overrides", "Fictional League::lakeside")).not.toBeNull();

		const res = await host.actions.routes.request("migrate", {
			method: "POST",
			user: admin,
			headers: { "X-EmDash-Request": "1" },
			body: { overrides: exported },
		});
		expect(res.status).toBe(200);
		const report = ((await res.json()) as { data: Record<string, unknown> }).data;
		expect(report).toMatchObject({ dryRun: false, rekeyed: 1, imported: 1, skippedExisting: 1, unchanged: 0, cacheCleared: 1 });
		expect((report.invalid as unknown[]).length).toBe(2);

		const ids = (await host.inspect.storage.list("overrides")).map((o) => o.id).sort();
		expect(ids).toEqual(["Fictional League::*::*::lakeside", "Fictional League::2026::*::northgate", "broken"]);
		expect(await host.inspect.storage.list("standings")).toHaveLength(0);
		expect(await host.inspect.kv.get("state:migration-0.2.0")).toMatchObject({ rekeyed: 1 });

		const again = (await host.transport.invokeRoute("migrate", { overrides: exported })) as Record<string, unknown>;
		expect(again).toMatchObject({ rekeyed: 0, imported: 0, unchanged: 2, skippedExisting: 2 });
	});
});
