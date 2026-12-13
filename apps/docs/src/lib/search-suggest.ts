// Shapes Pagefind results into the rows the header search dropdown shows.
// Kept free of DOM code so it can be unit tested in Node.

/** The parts of a Pagefind sub-result the dropdown uses. */
export interface PagefindSubResult {
	title: string;
	url: string;
	excerpt: string;
	anchor?: { id?: string };
	weighted_locations?: Array<{ weight: number }>;
	locations?: number[];
}

/** The parts of Pagefind's `result.data()` the dropdown uses. */
export interface PagefindPage {
	url: string;
	excerpt: string;
	meta: { title?: string };
	sub_results?: PagefindSubResult[];
}

/** One row in the dropdown. `excerpt` is safe HTML: escaped text plus <mark>. */
export interface Suggestion {
	title: string;
	heading?: string;
	url: string;
	excerpt: string;
}

/** Shown on an empty focus, before Pagefind has loaded. Slugs match the sidebar. */
export const POPULAR_PAGES: ReadonlyArray<{ slug: string; title: string; url: string; summary: string }> = [
	{
		slug: "getting-started",
		title: "Getting started",
		url: "/getting-started/",
		summary: "Start a club site from the template and add your first fixtures.",
	},
	{
		slug: "guides/make-it-your-clubs",
		title: "Make it your club's",
		url: "/guides/make-it-your-clubs/",
		summary: "Your club's name, colours, kit and crest.",
	},
	{
		slug: "plugins/installing",
		title: "Installing from the registry",
		url: "/plugins/installing/",
		summary: "Add Sports, Matchday and Roles to an existing EmDash site.",
	},
];

export const MIN_QUERY_LENGTH = 2;
export const MAX_SUGGESTIONS = 8;

const ENTITIES: Record<string, string> = {
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#39;": "'",
	"&#x27;": "'",
	"&amp;": "&",
};

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

/**
 * Pagefind escapes `<` and `>` in excerpts but leaves `&` raw, so decode the
 * common entities first and escape everything again. Only Pagefind's own
 * <mark> and </mark> survive as markup, and every <mark> is closed.
 */
export function safeExcerpt(excerpt: string): string {
	let open = false;
	let html = "";
	for (const part of excerpt.split(/(<mark>|<\/mark>)/)) {
		if (part === "<mark>") {
			if (!open) html += "<mark>";
			open = true;
		} else if (part === "</mark>") {
			if (open) html += "</mark>";
			open = false;
		} else {
			html += escapeHtml(part.replace(/&(?:lt|gt|quot|amp|#39|#x27);/g, (e) => ENTITIES[e] ?? e));
		}
	}
	return open ? `${html}</mark>` : html;
}

/** Escapes plain text for the title and heading lines. */
export function safeText(text: string): string {
	return escapeHtml(text);
}

/** A link to the page's top is just a link to the page. */
function cleanUrl(url: string): string {
	return url.replace(/#_top$/, "");
}

function score(sub: PagefindSubResult): number {
	if (sub.weighted_locations?.length) {
		return sub.weighted_locations.reduce((sum, l) => sum + l.weight, 0);
	}
	return sub.locations?.length ?? 0;
}

function isPageTop(sub: PagefindSubResult, pageTitle: string): boolean {
	return sub.anchor?.id === "_top" || !sub.url.includes("#") || sub.title === pageTitle;
}

function row(page: PagefindPage, sub?: PagefindSubResult): Suggestion {
	const title = page.meta.title ?? page.url;
	if (!sub || isPageTop(sub, title)) {
		return { title, url: cleanUrl(sub?.url ?? page.url), excerpt: safeExcerpt(sub?.excerpt ?? page.excerpt) };
	}
	return { title, heading: sub.title, url: cleanUrl(sub.url), excerpt: safeExcerpt(sub.excerpt) };
}

/**
 * One row per page, pointing at the heading with the most matches. When there
 * are fewer pages than `limit`, the spare rows go to each page's next-best
 * heading, listed straight after the page.
 */
export function shapeSuggestions(pages: PagefindPage[], limit = MAX_SUGGESTIONS): Suggestion[] {
	const top = pages.slice(0, limit);
	let spare = limit - top.length;
	const rows: Suggestion[] = [];
	for (const page of top) {
		const ranked = [...(page.sub_results ?? [])].sort((a, b) => score(b) - score(a));
		rows.push(row(page, ranked[0]));
		const extra = ranked[1];
		if (spare > 0 && extra && !isPageTop(extra, page.meta.title ?? page.url)) {
			rows.push(row(page, extra));
			spare -= 1;
		}
	}
	return rows;
}

/** The popular pages as dropdown rows, with the summary escaped like an excerpt. */
export function popularSuggestions(): Suggestion[] {
	return POPULAR_PAGES.map(({ title, url, summary }) => ({ title, url, excerpt: safeText(summary) }));
}

/** The live-region message for a finished search. */
export function resultsAnnouncement(count: number, query: string): string {
	if (count === 0) return `No results for ${query}`;
	return count === 1 ? "1 result" : `${count} results`;
}
