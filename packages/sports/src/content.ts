// content.ts: reading site content through ctx.content (content:read only).
//
// EmDash caps `content.list` at 100 items per page (checked in the installed
// emdash 1.5.0 runtime: MAX_LIST_LIMIT = 100), so the 0.1.x call with
// `limit: 500` silently returned at most 100 fixtures. Everything here
// follows the cursor until `hasMore` is false.

import type { PluginContext } from "emdash/plugin";

export type ContentReader = NonNullable<PluginContext["content"]>;

export interface ContentRow {
	id: string;
	slug: string | null;
	status: string;
	data: Record<string, unknown>;
}

/** Items per page; the host's maximum. */
export const PAGE_SIZE = 100;
/** Safety stop: 50 pages = 5,000 rows, far beyond one club's fixture list,
 * but a bound on the work one request can do inside the sandbox. */
export const MAX_PAGES = 50;

export interface ListAllResult {
	items: ContentRow[];
	/** True when MAX_PAGES was reached and more rows exist. */
	truncated: boolean;
}

export interface ListAllOptions {
	publishedOnly?: boolean;
	maxPages?: number;
}

/** Every row of a collection, following cursors. */
export async function listAll(
	content: ContentReader,
	collection: string,
	options: ListAllOptions = {},
): Promise<ListAllResult> {
	const items: ContentRow[] = [];
	const maxPages = options.maxPages ?? MAX_PAGES;
	let cursor: string | undefined;
	for (let page = 0; page < maxPages; page++) {
		const result = await content.list(collection, {
			limit: PAGE_SIZE,
			...(cursor ? { cursor } : {}),
			...(options.publishedOnly ? { where: { status: "published" } } : {}),
		});
		for (const item of result.items) {
			items.push({ id: item.id, slug: item.slug ?? null, status: item.status, data: item.data ?? {} });
		}
		if (!result.hasMore || !result.cursor) return { items, truncated: false };
		cursor = result.cursor;
	}
	return { items, truncated: true };
}

/**
 * Like `listAll`, but a missing collection gives an empty list instead of an
 * error. Used for the optional teams and competitions lookups: a site
 * without those collections still gets tables, with raw references as names.
 */
export async function listAllOptional(
	content: ContentReader,
	collection: string,
	options: ListAllOptions = {},
): Promise<ListAllResult> {
	try {
		return await listAll(content, collection, options);
	} catch {
		return { items: [], truncated: false };
	}
}
