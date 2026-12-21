// request.ts: the site context, competitions and tables load at most once
// per request, and a new request loads them again.

import { beforeEach, describe, expect, it, vi } from "vitest";

const emdash = vi.hoisted(() => ({
	getEmDashCollection: vi.fn(),
	getEmDashEntry: vi.fn(),
	getSiteSettingsWithCacheHint: vi.fn(),
	getMenuWithCacheHint: vi.fn(),
}));
vi.mock("emdash", () => emdash);

import { cachePage, loadCompetitions, loadMainCompetition, loadSite, loadTable, memo } from "../src/lib/request";
import { entry } from "./fakes";

const CLUBS = [
	entry("millhaven", { name: "Millhaven" }),
	entry("kestrelmoor", { name: "Kestrelmoor RFC", is_home_club: true }),
];
const COMPETITIONS = [
	entry("westmere-sevens", { name: "Westmere Sevens", season: "2026" }),
	entry("westmere-premiership", { name: "Westmere Premiership", season: "2026-27" }),
];
const TEAMS = [
	entry("kestrelmoor-academy", { name: "Academy", level: "academy", club: "kestrelmoor", competition: "westmere-sevens" }),
	entry("kestrelmoor-senior", { name: "Senior XV", level: "senior", club: "kestrelmoor", competition: "westmere-premiership" }),
];

function collections(byName: Record<string, unknown[]>) {
	emdash.getEmDashCollection.mockImplementation(async (collection: string) => ({
		entries: byName[collection] ?? [],
		cacheHint: { tags: [collection] },
	}));
}

beforeEach(() => {
	vi.clearAllMocks();
	emdash.getSiteSettingsWithCacheHint.mockResolvedValue({
		data: { title: "Kestrelmoor RFC", tagline: "Rugby on the moor", timezone: "Europe/London" },
		cacheHint: { tags: ["settings"] },
	});
	emdash.getMenuWithCacheHint.mockResolvedValue({ data: null, cacheHint: { tags: ["menu"] } });
	collections({ clubs: CLUBS, competitions: COMPETITIONS, teams: TEAMS });
});

describe("memo", () => {
	it("runs a loader once per request and key", async () => {
		const locals = {};
		const load = vi.fn(async () => 1);
		await Promise.all([memo(locals, "k", load), memo(locals, "k", load)]);
		await memo(locals, "other", load);
		await memo({}, "k", load);
		expect(load).toHaveBeenCalledTimes(3);
	});
});

describe("loadSite", () => {
	it("loads settings, menu and clubs once per request", async () => {
		const locals = {};
		const [a, b] = await Promise.all([loadSite(locals), loadSite(locals)]);
		expect(a).toBe(b);
		await loadSite(locals);
		expect(emdash.getSiteSettingsWithCacheHint).toHaveBeenCalledOnce();
		expect(emdash.getMenuWithCacheHint).toHaveBeenCalledOnce();
		expect(emdash.getEmDashCollection).toHaveBeenCalledOnce();
		expect(emdash.getEmDashCollection).toHaveBeenCalledWith("clubs", { limit: 200 });
	});

	it("gives the layout everything it shows", async () => {
		const site = await loadSite({});
		expect(site.title).toBe("Kestrelmoor RFC");
		expect(site.tagline).toBe("Rugby on the moor");
		expect(site.timeZone).toBe("Europe/London");
		expect(site.home?.slug).toBe("kestrelmoor");
		expect(site.clubs.size).toBe(2);
		expect(site.nav.map((n) => n.url)).toEqual(["/fixtures", "/results", "/table", "/news", "/calendar"]);
		expect(site.hints).toEqual([{ tags: ["settings"] }, { tags: ["menu"] }, { tags: ["clubs"] }]);
	});

	it("falls back to plain defaults when settings are empty", async () => {
		emdash.getSiteSettingsWithCacheHint.mockResolvedValue({ data: {}, cacheHint: {} });
		const site = await loadSite({});
		expect(site.title).toBe("Club");
		expect(site.tagline).toBeNull();
		expect(site.timeZone).toBe("UTC");
	});

	it("loads again for a new request", async () => {
		await loadSite({});
		await loadSite({});
		expect(emdash.getSiteSettingsWithCacheHint).toHaveBeenCalledTimes(2);
	});
});

describe("loadCompetitions and loadMainCompetition", () => {
	it("reads competitions once, however many pages ask", async () => {
		const locals = {};
		await Promise.all([loadCompetitions(locals), loadMainCompetition(locals), loadCompetitions(locals)]);
		const reads = emdash.getEmDashCollection.mock.calls.map(([c]) => c);
		expect(reads.filter((c) => c === "competitions")).toHaveLength(1);
		expect(reads.filter((c) => c === "clubs")).toHaveLength(1);
	});

	it("picks our senior team's competition", async () => {
		const main = await loadMainCompetition({});
		expect(main.team?.id).toBe("kestrelmoor-senior");
		expect(main.competition?.slug).toBe("westmere-premiership");
		expect(emdash.getEmDashCollection).toHaveBeenCalledWith("teams", { where: { club: "kestrelmoor" }, limit: 50 });
	});

	it("falls back to any team when our club has none", async () => {
		collections({ clubs: CLUBS, competitions: COMPETITIONS, teams: [] });
		const main = await loadMainCompetition({});
		expect(main.team).toBeNull();
		expect(main.competition?.slug).toBe("westmere-sevens");
		expect(emdash.getEmDashCollection).toHaveBeenCalledWith("teams", { limit: 1 });
	});
});

describe("loadTable", () => {
	it("asks the Sports plugin once per table and request", async () => {
		const handler = vi.fn(async () => ({ success: true, data: { rows: [], columns: [] } }));
		const locals = { emdash: { handlePublicPluginApiRoute: handler } };
		const origin = new URL("https://club.example/");
		const query = { competition: "westmere-sevens", season: "2026", group: "Pool A" };
		await Promise.all([loadTable(locals, origin, query), loadTable(locals, origin, { ...query })]);
		await loadTable(locals, origin, { ...query, group: "Pool B" });
		expect(handler).toHaveBeenCalledTimes(2);
	});
});

describe("cachePage", () => {
	function fakeCache(enabled: boolean) {
		return { enabled, set: vi.fn() };
	}

	it("passes the site's hints, the page's reads and the page lifetime in one call", async () => {
		const site = await loadSite({});
		const cache = fakeCache(true);
		cachePage({ cache }, site, [{ hints: [{ tags: ["news"] }] }, { tags: ["01STORY"] }]);
		expect(cache.set).toHaveBeenCalledOnce();
		expect(cache.set).toHaveBeenCalledWith({ maxAge: 300, swr: 86_400, tags: ["settings", "menu", "clubs", "news", "01STORY"] });
	});

	it("uses the short lifetime for a live match", async () => {
		const site = await loadSite({});
		const cache = fakeCache(true);
		cachePage({ cache }, site, [], { live: true });
		expect(cache.set).toHaveBeenCalledWith({ maxAge: 15, swr: 15, tags: ["settings", "menu", "clubs"] });
	});

	it("uses the short lifetime while the site has no clubs, so pages seen before setup soon refresh", async () => {
		const site = { ...(await loadSite({})), clubs: new Map() };
		const cache = fakeCache(true);
		cachePage({ cache }, site);
		expect(cache.set).toHaveBeenCalledWith({ maxAge: 15, swr: 15, tags: ["settings", "menu", "clubs"] });
	});

	it("does nothing where caching is off or missing", async () => {
		const site = await loadSite({});
		const cache = fakeCache(false);
		cachePage({ cache }, site);
		expect(cache.set).not.toHaveBeenCalled();
		expect(() => cachePage({}, site)).not.toThrow();
	});
});
