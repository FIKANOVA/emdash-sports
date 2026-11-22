// The shape of /docs-index.json: every docs page as plain Markdown, built at
// build time and read by the docs MCP server in the Worker.

export type PageStatus = "draft" | "stable" | "planned";

export interface DocPage {
	/** Page id without slashes at either end, "" for the home page. */
	slug: string;
	/** Path on the docs site, e.g. "/plugins/roles/". */
	path: string;
	title: string;
	description: string;
	/** Sidebar group, e.g. "Plugins". */
	section: string;
	status: PageStatus;
	/** Page source as Markdown, without frontmatter. */
	body: string;
}

export interface DocsIndex {
	site: string;
	generatedAt: string;
	pages: DocPage[];
}

/** "/plugins/roles/" for "plugins/roles", "/" for the home page. */
export function pathForSlug(slug: string): string {
	const clean = slug.replace(/^\/+|\/+$/g, "");
	return clean === "" || clean === "index" ? "/" : `/${clean}/`;
}

/** Normalise user input ("/plugins/roles/", "plugins/roles", full URL) to a slug. */
export function normaliseSlug(input: string): string {
	let value = input.trim();
	try {
		if (/^https?:\/\//i.test(value)) value = new URL(value).pathname;
	} catch {
		// Not a URL; treat as a path.
	}
	value = value.replace(/[#?].*$/, "").replace(/^\/+|\/+$/g, "");
	return value === "index" ? "" : value.toLowerCase();
}
