// Caching (SPEC M10, MS-25): how hints merge, when a page gets the short
// live lifetime, that every public content page passes its hints, and that
// every public route has a route rule while nothing under /_emdash does.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { anyLive, LIVE_LIFETIME, mergeHints, PAGE_LIFETIME, pageCacheOptions, ROUTE_RULES } from "../src/lib/cache";

const ROOT = join(import.meta.dirname, "..");
const PAGES = join(ROOT, "src", "pages");

describe("mergeHints", () => {
	it("keeps every tag once, in the order first seen", () => {
		expect(
			mergeHints([{ tags: ["clubs", "emdash:settings"] }, { hints: [{ tags: ["fixtures_results"] }, { tags: ["clubs"] }] }, { tags: ["01ABC"] }]),
		).toEqual({ tags: ["clubs", "emdash:settings", "fixtures_results", "01ABC"] });
	});

	it("keeps the newest lastModified", () => {
		const older = new Date("2026-12-01T10:00:00Z");
		const newer = new Date("2026-12-12T10:00:00Z");
		expect(mergeHints([{ lastModified: older }, { hints: [{ tags: ["news"], lastModified: newer }] }, { lastModified: older }])).toEqual({
			tags: ["news"],
			lastModified: newer,
		});
	});

	it("leaves out what no hint had", () => {
		expect(mergeHints([])).toEqual({});
		expect(mergeHints([{}, { hints: [] }, { tags: [] }])).toEqual({});
	});
});

describe("pageCacheOptions", () => {
	const site = { hints: [{ tags: ["emdash:settings", "emdash:menu:primary", "clubs"] }] };

	it("gives an ordinary page five minutes, a day stale, and every tag it read", () => {
		expect(pageCacheOptions([site, { hints: [{ tags: ["news"] }] }])).toEqual({
			maxAge: 300,
			swr: 86_400,
			tags: ["emdash:settings", "emdash:menu:primary", "clubs", "news"],
		});
	});

	it("gives a page with a live match about fifteen seconds", () => {
		const options = pageCacheOptions([site], { live: true });
		expect(options.maxAge).toBe(15);
		expect(options.swr).toBe(15);
		expect(options.tags).toEqual(["emdash:settings", "emdash:menu:primary", "clubs"]);
	});

	it("always sets both maxAge and swr, so a page never inherits a longer stale window", () => {
		for (const lifetime of [PAGE_LIFETIME, LIVE_LIFETIME]) {
			expect(lifetime.maxAge).toBeGreaterThan(0);
			expect(lifetime.swr).toBeGreaterThan(0);
		}
		expect(LIVE_LIFETIME.maxAge).toBeLessThanOrEqual(30);
	});
});

describe("anyLive", () => {
	it("is true only when a shown match is live", () => {
		expect(anyLive([{ status: "upcoming" }, { status: "live" }])).toBe(true);
		expect(anyLive([{ status: "upcoming" }, { status: "ft" }, { status: "postponed" }])).toBe(false);
		expect(anyLive([null, undefined])).toBe(false);
		expect(anyLive([])).toBe(false);
	});
});

// -- Pages and route rules ------------------------------------------------------

function pageFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? pageFiles(path) : name.endsWith(".astro") ? [path] : [];
	});
}

/** src/pages/news/index.astro -> /news, src/pages/[slug].astro -> /[slug]. */
function routeOf(file: string): string {
	const route = relative(PAGES, file)
		.replace(/\.astro$/, "")
		.replace(/(^|\/)index$/, "");
	return `/${route}`;
}

/** The 404 page is not a route of its own: pages rewrite to it after caching their miss. */
const NOT_ROUTES = new Set(["/404"]);

/** Pages for one visitor: forms and one-off links, never cached (SPEC MS-31). */
const PRIVATE_ROUTES = ["/reminders", "/reminders/confirm", "/reminders/unsubscribe"];

const allPages = pageFiles(PAGES)
	.map((path) => ({ route: routeOf(path), file: relative(ROOT, path), source: readFileSync(path, "utf8") }))
	.filter((p) => !NOT_ROUTES.has(p.route));
const pages = allPages.filter((p) => !PRIVATE_ROUTES.includes(p.route));
const privatePages = allPages.filter((p) => PRIVATE_ROUTES.includes(p.route));

/** Astro's route syntax as a regular expression: [param] is one segment, [...rest] any number. */
function matcher(pattern: string): RegExp {
	const body = pattern
		.split("/")
		.filter(Boolean)
		.map((segment) => (/^\[\.\.\.[^\]]+\]$/.test(segment) ? "(?:/.*)?" : `/${segment.replace(/\[[^\]]+\]/g, "[^/]+").replace(/\./g, "\\.")}`))
		.join("");
	return new RegExp(`^${body || "/"}/?$`);
}

describe("every public content page passes its cache hints", () => {
	it("finds the pages", () => {
		expect(pages.length).toBeGreaterThanOrEqual(15);
	});

	it.each(pages.map((p) => [p.file, p.source] as const))("%s calls cachePage(Astro, ctx, ...)", (_file, source) => {
		expect(source).toMatch(/import \{[^}]*\bcachePage\b[^}]*\} from "[./]+lib\/request"/);
		expect(source).toMatch(/\bcachePage\(Astro, ctx\b/);
	});

	it.each(pages.filter((p) => p.source.includes("Astro.rewrite(")).map((p) => [p.file, p.source] as const))(
		"%s caches its miss before rewriting to the 404 page",
		(_file, source) => {
			expect(source.indexOf("cachePage(Astro")).toBeGreaterThan(-1);
			expect(source.indexOf("cachePage(Astro")).toBeLessThan(source.indexOf("Astro.rewrite("));
		},
	);

	it("the match and home pages switch to the live lifetime for a live match", () => {
		const live = (route: string) => pages.find((p) => p.route === route)?.source ?? "";
		expect(live("/matches/[slug]")).toMatch(/cachePage\([^;]*\{ live: f\.status === "live" \}\)/);
		expect(live("/")).toMatch(/cachePage\([^;]*\{ live: featured\?\.status === "live" \}\)/);
	});
});

describe("the sign-up pages", () => {
	it("are all found", () => {
		expect(privatePages.map((p) => p.route).sort()).toEqual([...PRIVATE_ROUTES].sort());
	});

	it.each(privatePages.map((p) => [p.file, p.source] as const))("%s opts out of every cache", (_file, source) => {
		expect(source).toMatch(/\bprivatePage\(Astro\)/);
		expect(source).not.toMatch(/\bcachePage\(/);
	});
});

describe("route rules", () => {
	const rules = Object.keys(ROUTE_RULES);

	it("cover every public page route, and nothing else", () => {
		expect([...rules].sort()).toEqual(pages.map((p) => p.route).sort());
	});

	it("give every route the page lifetime", () => {
		for (const rule of Object.values(ROUTE_RULES)) expect(rule).toEqual(PAGE_LIFETIME);
	});

	it("have no catch-all rule", () => {
		expect(rules.filter((r) => r.includes("[..."))).toEqual([]);
	});

	it("never match the admin, the API or any other /_emdash route", () => {
		const emdashPaths = [
			"/_emdash/admin",
			"/_emdash/admin/content/news",
			"/_emdash/api/plugins/sports/calendar",
			"/_emdash/api/plugins/sports/standings",
			"/_emdash/api/content/news/01ABC/publish",
			"/_emdash/api/setup/status",
		];
		for (const path of emdashPaths) {
			const matching = rules.filter((rule) => matcher(rule).test(path));
			expect(matching, path).toEqual([]);
		}
	});

	it("the matcher used above agrees with Astro's route syntax", () => {
		expect(matcher("/").test("/")).toBe(true);
		expect(matcher("/news/[slug]").test("/news/a-story")).toBe(true);
		expect(matcher("/news/[slug]").test("/news/a/b")).toBe(false);
		expect(matcher("/[slug]").test("/about")).toBe(true);
		expect(matcher("/[slug]").test("/_emdash/admin")).toBe(false);
		expect(matcher("/[...slug]").test("/_emdash/admin")).toBe(true);
	});
});

describe("club-config.mjs", () => {
	const config = readFileSync(join(ROOT, "club-config.mjs"), "utf8");

	it("uses the Cloudflare cache provider with these route rules", () => {
		expect(config).toMatch(/import \{ cacheCloudflare \} from "@astrojs\/cloudflare\/cache"/);
		expect(config).toMatch(/import \{ ROUTE_RULES \} from "\.\/src\/lib\/cache\.ts"/);
		expect(config).toMatch(/cache: \{ provider: cacheCloudflare\(\) \}, routeRules: ROUTE_RULES/);
	});

	it("delivers the editing toolbar on the client, so cached pages stay the same for everyone", () => {
		expect(config).toMatch(/toolbar: "client"/);
	});
});
