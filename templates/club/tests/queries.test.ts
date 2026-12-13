// queries.ts: what each read asks the database for. getEmDashCollection and
// getEmDashEntry are stubbed; the tests check the filter, order and limit
// every query sends, and that none is unlimited.

import { beforeEach, describe, expect, it, vi } from "vitest";

const emdash = vi.hoisted(() => ({
	getEmDashCollection: vi.fn(),
	getEmDashEntry: vi.fn(),
}));
vi.mock("emdash", () => emdash);

import {
	allClubs,
	allCompetitions,
	anyTeam,
	clubFixtures,
	competitionFixtures,
	entryBySlug,
	FINISHED,
	latestNews,
	latestResults,
	LIMITS,
	listHint,
	mergeFound,
	NOT_FINISHED,
	playersNamed,
	teamPlayers,
	teamsOfClub,
	upcomingEvents,
	upcomingFixtures,
	type Found,
} from "../src/lib/queries";
import type { Fixture } from "../src/lib/content";
import { entry, fixture } from "./fakes";

const NOW = new Date("2026-12-13T12:00:00.000Z");
const HINT = { tags: ["fixtures_results"] };

function answer(entries: unknown[] = [], extra: Record<string, unknown> = {}) {
	return { entries, cacheHint: HINT, ...extra };
}

/** The filter of the nth getEmDashCollection call. */
function sent(n = 0): { collection: string; filter: Record<string, unknown> } {
	const call = emdash.getEmDashCollection.mock.calls[n];
	if (!call) throw new Error(`no call ${n}`);
	return { collection: call[0] as string, filter: call[1] as Record<string, unknown> };
}

beforeEach(() => {
	emdash.getEmDashCollection.mockReset();
	emdash.getEmDashEntry.mockReset();
	emdash.getEmDashCollection.mockResolvedValue(answer());
});

describe("cache tags on list reads", () => {
	it("keeps only the collection tag and the newest change, not every entry id", async () => {
		const lastModified = new Date("2026-12-12T09:00:00Z");
		emdash.getEmDashCollection.mockResolvedValueOnce(
			answer([], { cacheHint: { tags: ["fixtures_results", "01ABC", "01DEF"], lastModified } }),
		);
		const found = await latestResults({}, 5);
		expect(found.hints).toEqual([{ tags: ["fixtures_results"], lastModified }]);
	});

	it("tags with the collection even when EmDash sends no tags", () => {
		expect(listHint("news", {})).toEqual({ tags: ["news"] });
	});

	it("a single entry keeps its id tag", async () => {
		emdash.getEmDashEntry.mockResolvedValueOnce({ entry: entry("a"), cacheHint: { tags: ["news", "01ABC"] } });
		const found = await entryBySlug("news", "a");
		expect(found.hints).toEqual([{ tags: ["news", "01ABC"] }]);
	});
});

describe("fixture queries", () => {
	it("upcoming: not finished, from three hours ago, soonest first, limited", async () => {
		await upcomingFixtures({ competition: "westmere-premiership" }, 5, NOW);
		expect(sent()).toEqual({
			collection: "fixtures_results",
			filter: {
				where: {
					competition: "westmere-premiership",
					match_status: ["upcoming", "live", "postponed"],
					date: { gte: "2026-12-13T09:00:00.000Z" },
				},
				orderBy: { date: "asc" },
				limit: 5,
			},
		});
	});

	it("never asks for finished, cancelled or abandoned matches as upcoming", () => {
		for (const status of ["ft", "cancelled", "abandoned"]) expect(NOT_FINISHED).not.toContain(status);
	});

	it("results: finished (and older spellings of it), newest first, limited", async () => {
		await latestResults({ team: "kestrelmoor-senior" }, 5);
		expect(sent().filter).toEqual({
			where: { team: "kestrelmoor-senior", match_status: ["ft", "completed", "full-time", "result"] },
			orderBy: { date: "desc" },
			limit: 5,
		});
		expect(FINISHED).toContain("ft");
	});

	it("one competition's season or pool, earliest first", async () => {
		await competitionFixtures("westmere-sevens", { season: "2026", pool: "Pool A" });
		expect(sent().filter).toEqual({
			where: { competition: "westmere-sevens", season: "2026", pool: "Pool A" },
			orderBy: { date: "asc" },
			limit: LIMITS.season,
		});
	});

	it("leaves out a season or pool that is not given", async () => {
		await competitionFixtures("westmere-premiership", { season: null });
		expect(sent().filter.where).toEqual({ competition: "westmere-premiership" });
	});

	it("one club: a home read and an away read, merged soonest first", async () => {
		emdash.getEmDashCollection
			.mockResolvedValueOnce(answer([entry("b", { home_team: "kestrelmoor", away_team: "millhaven", date: "2026-12-27T13:00:00Z", match_status: "upcoming" })]))
			.mockResolvedValueOnce(answer([entry("a", { home_team: "millhaven", away_team: "kestrelmoor", date: "2026-12-20T13:00:00Z", match_status: "upcoming" })]));
		const found = await clubFixtures("kestrelmoor", "upcoming", 3, NOW);
		expect(sent(0).filter.where).toMatchObject({ home_team: "kestrelmoor" });
		expect(sent(1).filter.where).toMatchObject({ away_team: "kestrelmoor" });
		expect(sent(0).filter.limit).toBe(3);
		expect(found.entries.map((f) => f.slug)).toEqual(["a", "b"]);
		expect(found.hints).toEqual([HINT, HINT]);
	});

	it("one club's results come back newest first", async () => {
		emdash.getEmDashCollection
			.mockResolvedValueOnce(answer([entry("old", { date: "2026-09-05T13:00:00Z", match_status: "ft" })]))
			.mockResolvedValueOnce(answer([entry("new", { date: "2026-11-14T13:00:00Z", match_status: "ft" })]));
		const found = await clubFixtures("kestrelmoor", "results", 4);
		expect(sent(0).filter.orderBy).toEqual({ date: "desc" });
		expect(found.entries.map((f) => f.slug)).toEqual(["new", "old"]);
	});

	it("all of one club's matches: newest kept when cut, returned earliest first", async () => {
		emdash.getEmDashCollection
			.mockResolvedValueOnce(answer([entry("c", { date: "2026-11-01T00:00:00Z" }), entry("a", { date: "2026-09-01T00:00:00Z" })]))
			.mockResolvedValueOnce(answer([entry("b", { date: "2026-10-01T00:00:00Z" })]));
		const found = await clubFixtures("kestrelmoor", "all", 2);
		expect(sent(0).filter).toEqual({ where: { home_team: "kestrelmoor" }, orderBy: { date: "desc" }, limit: 2 });
		expect(found.entries.map((f) => f.slug)).toEqual(["b", "c"]);
		expect(found.hasMore).toBe(true);
	});
});

describe("mergeFound", () => {
	const found = (entries: Fixture[]): Found<Fixture> => ({ entries, hints: [HINT], hasMore: false, nextCursor: null });

	it("drops a match both reads returned", () => {
		const same = fixture("same");
		const merged = mergeFound(found([same]), found([fixture("same")]), "asc", 10);
		expect(merged.entries).toHaveLength(1);
		expect(merged.hasMore).toBe(false);
	});
});

describe("other queries", () => {
	it("small collections are read whole but bounded", async () => {
		await allClubs();
		await allCompetitions();
		expect(sent(0)).toEqual({ collection: "clubs", filter: { limit: LIMITS.clubs } });
		expect(sent(1)).toEqual({ collection: "competitions", filter: { limit: LIMITS.competitions } });
	});

	it("says so when a small collection is cut short", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		emdash.getEmDashCollection.mockResolvedValueOnce(answer([], { hasMore: true }));
		await allClubs();
		expect(warn).toHaveBeenCalledOnce();
		warn.mockRestore();
	});

	it("our club's teams, or any one team", async () => {
		await teamsOfClub("kestrelmoor");
		await anyTeam();
		expect(sent(0)).toEqual({ collection: "teams", filter: { where: { club: "kestrelmoor" }, limit: LIMITS.teams } });
		expect(sent(1)).toEqual({ collection: "teams", filter: { limit: 1 } });
	});

	it("a team's squad by number", async () => {
		await teamPlayers("kestrelmoor-senior");
		expect(sent()).toEqual({
			collection: "players",
			filter: { where: { team: "kestrelmoor-senior" }, orderBy: { squad_number: "asc", created_at: "desc" }, limit: LIMITS.squad },
		});
	});

	it("only the players a match names, and no read without names", async () => {
		await playersNamed([]);
		expect(emdash.getEmDashCollection).not.toHaveBeenCalled();
		await playersNamed(["Joel Ambrose", "Rafe Delacourt", "Joel Ambrose"]);
		expect(sent()).toEqual({ collection: "players", filter: { where: { name: ["Joel Ambrose", "Rafe Delacourt"] }, limit: 4 } });
	});

	it("news newest first, with cursor paging", async () => {
		emdash.getEmDashCollection.mockResolvedValueOnce(answer([], { hasMore: true, nextCursor: "abc" }));
		const page = await latestNews(10);
		expect(sent(0)).toEqual({ collection: "news", filter: { orderBy: { published_at: "desc" }, limit: 10 } });
		expect(page.nextCursor).toBe("abc");
		await latestNews(10, "abc");
		expect(sent(1).filter.cursor).toBe("abc");
	});

	it("events from yesterday on, soonest first, limited", async () => {
		await upcomingEvents(20, NOW);
		expect(sent()).toEqual({
			collection: "events",
			filter: { where: { event_date: { gte: "2026-12-12T12:00:00.000Z" } }, orderBy: { event_date: "asc" }, limit: 20 },
		});
	});

	it("single entries by slug, with their cache hint", async () => {
		emdash.getEmDashEntry.mockResolvedValueOnce({ entry: entry("about", { title: "About" }), cacheHint: HINT, isPreview: false });
		const found = await entryBySlug("pages", "about");
		expect(emdash.getEmDashEntry).toHaveBeenCalledWith("pages", "about");
		expect(found.entry?.data.title).toBe("About");
		expect(found.hints).toEqual([HINT]);
	});

	it("a failed read is logged and comes back empty", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		emdash.getEmDashCollection.mockResolvedValueOnce({ entries: [], error: new Error("boom"), cacheHint: {} });
		const found = await latestNews(3);
		expect(found.entries).toEqual([]);
		expect(error).toHaveBeenCalledOnce();
		error.mockRestore();
	});
});

describe("every query is limited", () => {
	it("sends a positive limit on every read", async () => {
		emdash.getEmDashEntry.mockResolvedValue({ entry: null, cacheHint: {}, isPreview: false });
		await Promise.all([
			allClubs(),
			allCompetitions(),
			teamsOfClub("kestrelmoor"),
			anyTeam(),
			upcomingFixtures({}, LIMITS.list, NOW),
			latestResults({}, LIMITS.list),
			competitionFixtures("westmere-premiership"),
			clubFixtures("kestrelmoor", "all", LIMITS.club),
			clubFixtures("kestrelmoor", "upcoming", 4, NOW),
			clubFixtures("kestrelmoor", "results", 4),
			teamPlayers("kestrelmoor-senior"),
			playersNamed(["Joel Ambrose"]),
			latestNews(3),
			upcomingEvents(),
		]);
		const calls = emdash.getEmDashCollection.mock.calls;
		expect(calls.length).toBeGreaterThan(10);
		for (const [collection, filter] of calls) {
			expect(filter, collection as string).toHaveProperty("limit");
			expect((filter as { limit: number }).limit).toBeGreaterThan(0);
			expect((filter as { limit: number }).limit).toBeLessThanOrEqual(LIMITS.season);
		}
	});
});
