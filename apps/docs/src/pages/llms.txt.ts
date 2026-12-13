// llms.txt: an index of every docs page for AI tools (https://llmstxt.org).
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

import { sidebar } from "../sidebar.mjs";
import { pathForSlug } from "../lib/docs-index";
import { flattenSidebar } from "../lib/sidebar-pages";

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
	const base = site ?? new URL("https://matchsheet.fikanova.com");
	const docs = await getCollection("docs", (entry) => entry.id !== "404");
	const byId = new Map(docs.map((d) => [d.id === "index" ? "" : d.id, d]));
	const links = flattenSidebar(sidebar ?? []);
	const listed = new Set<string>();

	const lines = [
		"# MatchSheet",
		"",
		"> Open-source sports plugins for EmDash CMS: fixtures, results, league tables, calendar feeds, match reminders and access roles for staff and volunteers, for any club in a supported sport.",
		"",
		`Docs MCP server (read-only tools list_pages, get_page, search_docs): ${new URL("/mcp", base).toString()}`,
		`Every page as JSON: ${new URL("/docs-index.json", base).toString()}`,
	];

	let section = "";
	for (const link of links) {
		const slug = link.slug === "index" ? "" : link.slug;
		const entry = byId.get(slug);
		if (!entry) continue;
		if (link.section !== section) {
			section = link.section;
			lines.push("", `## ${section}`, "");
		}
		listed.add(slug);
		const flag = entry.data.status === "stable" ? "" : ` (${entry.data.status})`;
		const description = entry.data.description ? `: ${entry.data.description}` : "";
		lines.push(`- [${link.label}](${new URL(pathForSlug(slug), base).toString()})${flag}${description}`);
	}

	const others = docs.filter((d) => !listed.has(d.id === "index" ? "" : d.id));
	if (others.length > 0) {
		lines.push("", "## Other", "");
		for (const entry of others.toSorted((a, b) => a.id.localeCompare(b.id))) {
			lines.push(`- [${entry.data.title}](${new URL(pathForSlug(entry.id), base).toString()})`);
		}
	}

	return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
