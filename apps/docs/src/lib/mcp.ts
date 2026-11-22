// The docs MCP server: read-only tools over the MatchSheet documentation.
// Built fresh for every request, because the stateless transport refuses a
// server that is already connected.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { normaliseSlug, type DocsIndex } from "./docs-index";
import { searchPages } from "./search";

/** The part of a Cloudflare AI Search binding the server uses. */
export interface AiSearchLike {
	search(request: {
		messages: { role: "user"; content: string }[];
		ai_search_options?: { retrieval?: { max_num_results?: number } };
	}): Promise<{ chunks: { text: string; score?: number; item: { key: string } }[] }>;
}

type TextResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const text = (value: string, isError = false): TextResult => ({
	content: [{ type: "text", text: value }],
	...(isError ? { isError: true } : {}),
});

export function listPagesText(index: DocsIndex, section?: string): string {
	const wanted = section?.trim().toLowerCase();
	const pages = index.pages.filter((p) => !wanted || p.section.toLowerCase() === wanted);
	if (pages.length === 0) return `No pages in section "${section}".`;
	return pages
		.map((p) => {
			const flag = p.status === "stable" ? "" : ` [${p.status}]`;
			return `- ${p.title}${flag} (slug: "${p.slug}", section: ${p.section}) ${new URL(p.path, index.site).toString()}\n  ${p.description}`;
		})
		.join("\n");
}

export function getPageText(index: DocsIndex, slug: string): TextResult {
	const wanted = normaliseSlug(slug);
	const page = index.pages.find((p) => p.slug === wanted);
	if (!page) {
		const suggestions = searchPages(index.pages, wanted.replace(/[/-]/g, " "), 3)
			.map((h) => `"${h.slug}"`)
			.join(", ");
		return text(`No page with slug "${slug}".${suggestions ? ` Did you mean ${suggestions}?` : ""} Use list_pages to see every slug.`, true);
	}
	const url = new URL(page.path, index.site).toString();
	const status = page.status === "stable" ? "" : `\n> Status: ${page.status}. Details may change.\n`;
	return text(`# ${page.title}\n\nSource: ${url}\n${status}\n${page.body.trim()}\n`);
}

export function keywordSearchText(index: DocsIndex, query: string, limit: number): string {
	const hits = searchPages(index.pages, query, limit);
	if (hits.length === 0) return "No matching docs found.";
	return hits
		.map((h) => `<result source="${new URL(h.path, index.site).toString()}" slug="${h.slug}" score="${h.score}">\n${h.title}: ${h.snippet}\n</result>`)
		.join("\n");
}

export function buildMcpServer(loadIndex: () => Promise<DocsIndex>, aiSearch?: AiSearchLike): McpServer {
	const server = new McpServer({ name: "matchsheet-docs", version: "1.0.0" });

	server.registerTool(
		"list_pages",
		{
			title: "List MatchSheet docs pages",
			description: "List every page of the MatchSheet documentation with its slug, section, URL and summary.",
			inputSchema: {
				section: z.string().max(100).optional().describe('Only pages in this sidebar section, e.g. "Plugins".'),
			},
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ section }) => text(listPagesText(await loadIndex(), section)),
	);

	server.registerTool(
		"get_page",
		{
			title: "Get a MatchSheet docs page",
			description: "Return one MatchSheet docs page as Markdown. Pass a slug from list_pages, a path or a full URL.",
			inputSchema: {
				slug: z.string().max(300).describe('Page slug such as "plugins/roles", a path, or a docs URL.'),
			},
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ slug }) => getPageText(await loadIndex(), slug),
	);

	server.registerTool(
		"search_docs",
		{
			title: "Search MatchSheet documentation",
			description: "Search the MatchSheet docs. Returns matching passages with their source URLs.",
			inputSchema: {
				query: z.string().min(1).max(1000).describe("What to look for, in plain words."),
				max_results: z.number().int().min(1).max(20).optional().describe("Maximum results. Defaults to 8."),
			},
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ query, max_results }) => {
			const limit = max_results ?? 8;
			if (aiSearch) {
				try {
					const results = await aiSearch.search({
						messages: [{ role: "user", content: query }],
						ai_search_options: { retrieval: { max_num_results: limit } },
					});
					if (results.chunks.length > 0) {
						return text(
							results.chunks
								.map((c) => {
									const score = typeof c.score === "number" ? c.score.toFixed(3) : "n/a";
									return `<result source="${c.item.key}" score="${score}">\n${c.text}\n</result>`;
								})
								.join("\n"),
						);
					}
				} catch {
					// AI Search unavailable: fall through to keyword search.
				}
			}
			return text(keywordSearchText(await loadIndex(), query, limit));
		},
	);

	return server;
}
