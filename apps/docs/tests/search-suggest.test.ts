import { describe, expect, it } from "vitest";

import { flattenSidebar } from "../src/lib/sidebar-pages";
import {
	MAX_SUGGESTIONS,
	POPULAR_PAGES,
	popularSuggestions,
	resultsAnnouncement,
	safeExcerpt,
	safeText,
	shapeSuggestions,
	type PagefindPage,
} from "../src/lib/search-suggest";
import { sidebar } from "../src/sidebar.mjs";

describe("safeExcerpt", () => {
	it("keeps Pagefind's <mark> and escapes everything else", () => {
		expect(safeExcerpt('a <mark>roles</mark> <img src=x onerror="alert(1)">')).toBe(
			"a <mark>roles</mark> &lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
		);
	});

	it("does not double-escape entities Pagefind already escaped", () => {
		expect(safeExcerpt("wrangler d1 execute <mark>&lt;database&gt;</mark>")).toBe(
			"wrangler d1 execute <mark>&lt;database&gt;</mark>",
		);
	});

	it("escapes the raw ampersands Pagefind leaves in", () => {
		expect(safeExcerpt("standings?competition=&season=&group=")).toBe(
			"standings?competition=&amp;season=&amp;group=",
		);
	});

	it("drops marks with attributes and other tags", () => {
		expect(safeExcerpt('<mark class="x">a</mark><script>b</script>')).toBe(
			"&lt;mark class=&quot;x&quot;&gt;a&lt;script&gt;b&lt;/script&gt;",
		);
	});

	it("closes an unclosed mark and ignores a stray closing one", () => {
		expect(safeExcerpt("</mark>a <mark>b")).toBe("a <mark>b</mark>");
	});
});

describe("safeText", () => {
	it("escapes titles and headings", () => {
		expect(safeText(`Tom & Jerry's <b>"cup"</b>`)).toBe(
			"Tom &amp; Jerry&#39;s &lt;b&gt;&quot;cup&quot;&lt;/b&gt;",
		);
	});
});

const rolesPage: PagefindPage = {
	url: "/plugins/roles/",
	excerpt: "MatchSheet <mark>Roles.</mark>",
	meta: { title: "MatchSheet Roles" },
	sub_results: [
		{
			title: "MatchSheet Roles",
			url: "/plugins/roles/#_top",
			excerpt: "MatchSheet <mark>Roles.</mark>",
			anchor: { id: "_top" },
			weighted_locations: [{ weight: 1 }],
		},
		{
			title: "What roles cannot do",
			url: "/plugins/roles/#what-roles-cannot-do",
			excerpt: "What <mark>roles</mark> cannot do.",
			anchor: { id: "what-roles-cannot-do" },
			weighted_locations: [{ weight: 2 }, { weight: 1 }],
		},
		{
			title: "What it does",
			url: "/plugins/roles/#what-it-does",
			excerpt: "MatchSheet <mark>Roles:</mark> you cannot save",
			anchor: { id: "what-it-does" },
			weighted_locations: [{ weight: 1 }, { weight: 0.5 }],
		},
	],
};

function plainPage(n: number): PagefindPage {
	return { url: `/p${n}/`, excerpt: `page ${n}`, meta: { title: `Page ${n}` } };
}

describe("shapeSuggestions", () => {
	it("links a page's row to its best-matching heading", () => {
		const [first] = shapeSuggestions([rolesPage]);
		expect(first).toEqual({
			title: "MatchSheet Roles",
			heading: "What roles cannot do",
			url: "/plugins/roles/#what-roles-cannot-do",
			excerpt: "What <mark>roles</mark> cannot do.",
		});
	});

	it("uses spare rows for the next-best heading, straight after its page", () => {
		const rows = shapeSuggestions([rolesPage, plainPage(1)]);
		expect(rows.map((r) => r.url)).toEqual([
			"/plugins/roles/#what-roles-cannot-do",
			"/plugins/roles/#what-it-does",
			"/p1/",
		]);
	});

	it("shows the page itself, without #_top, when the top section matches best", () => {
		const page: PagefindPage = {
			...rolesPage,
			sub_results: [rolesPage.sub_results![0]!],
		};
		expect(shapeSuggestions([page])).toEqual([
			{ title: "MatchSheet Roles", url: "/plugins/roles/", excerpt: "MatchSheet <mark>Roles.</mark>" },
		]);
	});

	it("falls back to the page excerpt when there are no sub-results", () => {
		expect(shapeSuggestions([plainPage(1)])).toEqual([{ title: "Page 1", url: "/p1/", excerpt: "page 1" }]);
	});

	it("never returns more than the limit", () => {
		const pages = Array.from({ length: 12 }, (_, i) => plainPage(i));
		expect(shapeSuggestions(pages)).toHaveLength(MAX_SUGGESTIONS);
		expect(shapeSuggestions([rolesPage, rolesPage, rolesPage], 4)).toHaveLength(4);
	});

	it("escapes hostile excerpts", () => {
		const page: PagefindPage = { url: "/x/", excerpt: "<script>x</script>", meta: { title: "X" } };
		expect(shapeSuggestions([page])[0]!.excerpt).toBe("&lt;script&gt;x&lt;/script&gt;");
	});
});

describe("popular pages", () => {
	it("point at pages in the sidebar", () => {
		const slugs = new Set(flattenSidebar(sidebar ?? []).map((l) => l.slug));
		for (const page of POPULAR_PAGES) {
			expect(slugs.has(page.slug), page.slug).toBe(true);
			expect(page.url).toBe(`/${page.slug}/`);
		}
	});

	it("escape their summaries", () => {
		expect(popularSuggestions()[1]!.excerpt).toBe("Your club&#39;s name, colours, kit and crest.");
	});
});

describe("resultsAnnouncement", () => {
	it("counts results and names an empty query", () => {
		expect(resultsAnnouncement(0, "zzz")).toBe("No results for zzz");
		expect(resultsAnnouncement(1, "a")).toBe("1 result");
		expect(resultsAnnouncement(5, "a")).toBe("5 results");
	});
});
