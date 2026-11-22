// Keyword search over the docs index. Used by the docs MCP server when no
// Cloudflare AI Search binding is configured, so the tool always works.

import type { DocPage } from "./docs-index";

export interface SearchHit {
	slug: string;
	path: string;
	title: string;
	section: string;
	score: number;
	snippet: string;
}

const WORD = /[\p{L}\p{N}][\p{L}\p{N}_:-]*/gu;
const STOP = new Set([
	"a", "an", "and", "are", "can", "do", "does", "for", "how", "i", "in", "is", "it", "of", "on", "or",
	"the", "to", "what", "when", "where", "which", "with", "my", "me", "we", "you",
]);

/** Lower-case search terms from a query, without stop words or duplicates. */
export function terms(query: string): string[] {
	const out: string[] = [];
	for (const match of query.toLowerCase().matchAll(WORD)) {
		const word = match[0];
		if (STOP.has(word) || out.includes(word)) continue;
		out.push(word);
	}
	return out;
}

function countOccurrences(haystack: string, needle: string): number {
	let count = 0;
	let from = 0;
	for (;;) {
		const at = haystack.indexOf(needle, from);
		if (at === -1) return count;
		count += 1;
		from = at + needle.length;
	}
}

/** A short excerpt around the first matching term, on one line. */
export function snippetFor(body: string, words: string[], radius = 120): string {
	const flat = body.replace(/\s+/g, " ").trim();
	const lower = flat.toLowerCase();
	let at = -1;
	for (const word of words) {
		const found = lower.indexOf(word);
		if (found !== -1 && (at === -1 || found < at)) at = found;
	}
	if (at === -1) return flat.slice(0, radius * 2) + (flat.length > radius * 2 ? "…" : "");
	const start = Math.max(0, at - radius);
	const end = Math.min(flat.length, at + radius);
	return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}

/**
 * Rank pages for a query. Title matches weigh most, then description and
 * section, then body occurrences (capped so long pages do not win by length).
 * Pages missing a term are kept but scored lower, so partial matches still show.
 */
export function searchPages(pages: readonly DocPage[], query: string, limit = 8): SearchHit[] {
	const words = terms(query);
	if (words.length === 0) return [];

	const hits: SearchHit[] = [];
	for (const page of pages) {
		const title = page.title.toLowerCase();
		const meta = `${page.description} ${page.section} ${page.slug}`.toLowerCase();
		const body = page.body.toLowerCase();
		let score = 0;
		let matched = 0;
		for (const word of words) {
			const inTitle = title.includes(word);
			const inMeta = meta.includes(word);
			const inBody = Math.min(countOccurrences(body, word), 10);
			if (inTitle || inMeta || inBody > 0) matched += 1;
			score += (inTitle ? 10 : 0) + (inMeta ? 4 : 0) + inBody;
		}
		if (matched === 0) continue;
		score *= matched / words.length;
		hits.push({
			slug: page.slug,
			path: page.path,
			title: page.title,
			section: page.section,
			score: Math.round(score * 100) / 100,
			snippet: snippetFor(page.body, words),
		});
	}

	hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
	return hits.slice(0, Math.max(1, Math.min(limit, 20)));
}
