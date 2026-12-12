import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { askDocsUrl } from "../src/lib/ask-docs";
import { normaliseSlug, pathForSlug, type DocsIndex } from "../src/lib/docs-index";
import { getPageText, keywordSearchText, listPagesText } from "../src/lib/mcp";
import { searchPages, terms } from "../src/lib/search";
import { flattenSidebar } from "../src/lib/sidebar-pages";
import { sidebar } from "../src/sidebar.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const contentDir = join(root, "src/content/docs");

function contentFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
		d.isDirectory() ? contentFiles(join(dir, d.name)) : /\.mdx?$/.test(d.name) ? [join(dir, d.name)] : [],
	);
}

// 404 is Starlight's not-found page, not part of the docs.
const files = contentFiles(contentDir).filter((f) => !/[\\/]404\.mdx?$/.test(f));
const slugOf = (file: string) => relative(contentDir, file).replace(/\.mdx?$/, "");

describe("sidebar and content", () => {
	const links = flattenSidebar(sidebar ?? []);

	it("links every sidebar slug to a page", () => {
		for (const link of links) {
			const base = join(contentDir, link.slug);
			expect(existsSync(`${base}.md`) || existsSync(`${base}.mdx`), link.slug).toBe(true);
		}
	});

	it("lists every page in the sidebar, so llms.txt covers them all", () => {
		const listed = new Set(links.map((l) => l.slug));
		for (const file of files) expect(listed.has(slugOf(file)), slugOf(file)).toBe(true);
	});

	it("gives every page a title and description", () => {
		for (const file of files) {
			const front = readFileSync(file, "utf8").split("---")[1] ?? "";
			expect(front, slugOf(file)).toMatch(/^title: .+/m);
			expect(front, slugOf(file)).toMatch(/^description: .+/m);
		}
	});
});

describe("MS-14: Roles limits on the plugin's first docs page", () => {
	const page = readFileSync(join(contentDir, "plugins/roles.md"), "utf8");
	const body = page.split("---").slice(2).join("---");
	const opening = body.slice(0, 900);

	it("states up front that Roles does not hide content and does not scope deletes", () => {
		expect(opening).toMatch(/does not hide content/i);
		expect(opening).toMatch(/does not scope deletes/i);
	});

	it("has a 'What roles cannot do' section", () => {
		expect(body).toMatch(/^## What roles cannot do$/m);
	});
});

describe("fictional data and house style", () => {
	const banned = [/nondescripts/i, /\bKCB\b/, /kabras/i, /nondies/i, /emdash-cms\/emdash\/.*logo/i];
	const american = [/\bcolor\b(?![-:])/i, /\borganiz/i, /\blicense\b(?![:"])/];

	it("names no real club", () => {
		for (const file of files) {
			const text = readFileSync(file, "utf8");
			for (const pattern of banned) expect(text, `${slugOf(file)} ${pattern}`).not.toMatch(pattern);
		}
	});

	it("uses British spelling in prose", () => {
		for (const file of files) {
			// Ignore code: fenced blocks and inline code.
			const prose = readFileSync(file, "utf8").replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
			for (const pattern of american) expect(prose, `${slugOf(file)} ${pattern}`).not.toMatch(pattern);
		}
	});
});

describe("Ask the docs configuration", () => {
	it("is hidden when unset, blank or not https", () => {
		expect(askDocsUrl(undefined)).toBeUndefined();
		expect(askDocsUrl("  ")).toBeUndefined();
		expect(askDocsUrl("http://example.test/")).toBeUndefined();
		expect(askDocsUrl("not a url")).toBeUndefined();
	});

	it("accepts an https URL", () => {
		expect(askDocsUrl(" https://search.example.test/ ")).toBe("https://search.example.test/");
	});
});

describe("slugs", () => {
	it("maps slugs to paths and back", () => {
		expect(pathForSlug("")).toBe("/");
		expect(pathForSlug("index")).toBe("/");
		expect(pathForSlug("plugins/roles")).toBe("/plugins/roles/");
		expect(normaliseSlug("/plugins/roles/")).toBe("plugins/roles");
		expect(normaliseSlug("https://matchsheet.fikanova.com/plugins/roles/#capabilities")).toBe("plugins/roles");
		expect(normaliseSlug("index")).toBe("");
	});
});

const index: DocsIndex = {
	site: "https://matchsheet.fikanova.com/",
	generatedAt: "2026-11-22T00:00:00.000Z",
	pages: [
		{ slug: "", path: "/", title: "MatchSheet", description: "Sports plugins", section: "Start here", status: "stable", body: "Fixtures and tables." },
		{
			slug: "plugins/roles",
			path: "/plugins/roles/",
			title: "MatchSheet Roles",
			description: "Who can save and publish",
			section: "Plugins",
			status: "draft",
			body: "Roles does not hide content and does not scope deletes. Give volunteers the Contributor role.",
		},
		{
			slug: "sports/sport-packs",
			path: "/sports/sport-packs/",
			title: "Sport packs",
			description: "Rugby union, sevens and football",
			section: "Sports",
			status: "stable",
			body: "A try is worth 5 points. Football goals are worth 1. The try bonus needs 4 tries.",
		},
	],
};

describe("keyword search", () => {
	it("drops stop words and duplicates", () => {
		expect(terms("What is the try bonus? try")).toEqual(["try", "bonus"]);
	});

	it("ranks title and body matches", () => {
		const hits = searchPages(index.pages, "try bonus");
		expect(hits[0]?.slug).toBe("sports/sport-packs");
		expect(hits[0]?.snippet).toMatch(/try/i);
	});

	it("finds Roles limits", () => {
		expect(searchPages(index.pages, "scope deletes")[0]?.slug).toBe("plugins/roles");
	});

	it("returns nothing for an empty query or no match", () => {
		expect(searchPages(index.pages, "the of")).toEqual([]);
		expect(searchPages(index.pages, "cricket")).toEqual([]);
	});

	it("caps results", () => {
		expect(searchPages(index.pages, "points", 1)).toHaveLength(1);
	});
});

describe("docs MCP tool output", () => {
	it("lists pages with status flags and absolute URLs", () => {
		const out = listPagesText(index);
		expect(out).toContain("MatchSheet Roles [draft]");
		expect(out).toContain("https://matchsheet.fikanova.com/plugins/roles/");
		expect(listPagesText(index, "sports")).not.toContain("Roles");
		expect(listPagesText(index, "nowhere")).toMatch(/No pages/);
	});

	it("gets a page by slug, path or URL", () => {
		for (const ref of ["plugins/roles", "/plugins/roles/", "https://matchsheet.fikanova.com/plugins/roles/"]) {
			const result = getPageText(index, ref);
			expect(result.isError).toBeUndefined();
			expect(result.content[0]?.text).toContain("does not scope deletes");
		}
	});

	it("reports an unknown page as an error with suggestions", () => {
		const result = getPageText(index, "roles");
		expect(result.isError).toBe(true);
		expect(result.content[0]?.text).toContain('"plugins/roles"');
	});

	it("formats keyword search results with sources", () => {
		expect(keywordSearchText(index, "football", 5)).toContain('source="https://matchsheet.fikanova.com/sports/sport-packs/"');
		expect(keywordSearchText(index, "cricket", 5)).toBe("No matching docs found.");
	});
});
