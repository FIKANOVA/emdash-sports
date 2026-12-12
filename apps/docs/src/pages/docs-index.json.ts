// Every docs page as Markdown, for the docs MCP server. Prerendered.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

import { sidebar } from "../sidebar.mjs";
import { pathForSlug, type DocPage, type DocsIndex } from "../lib/docs-index";
import { flattenSidebar } from "../lib/sidebar-pages";

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
	const docs = await getCollection("docs", (entry) => entry.id !== "404");
	const order = flattenSidebar(sidebar ?? []);
	const position = (id: string) => {
		const at = order.findIndex((l) => (l.slug === "index" ? "" : l.slug) === id);
		return at === -1 ? Number.MAX_SAFE_INTEGER : at;
	};

	const pages: DocPage[] = docs
		.map((entry) => {
			const slug = entry.id === "index" ? "" : entry.id;
			return {
				slug,
				path: pathForSlug(slug),
				title: entry.data.title,
				description: entry.data.description ?? "",
				section: order.find((l) => (l.slug === "index" ? "" : l.slug) === slug)?.section ?? "Other",
				status: entry.data.status,
				body: entry.body ?? "",
			};
		})
		.sort((a, b) => position(a.slug) - position(b.slug) || a.slug.localeCompare(b.slug));

	const index: DocsIndex = {
		site: (site ?? new URL("https://matchsheet.fikanova.com")).toString(),
		generatedAt: new Date().toISOString(),
		pages,
	};
	return new Response(JSON.stringify(index), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
