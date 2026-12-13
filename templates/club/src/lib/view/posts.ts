// view/posts.ts: news stories and club events as lists show them.
// Pure functions: no Astro, no EmDash calls.

import { slugOf, text, type Entry } from "../content";

export interface StorySummary {
	slug: string;
	title: string | null;
	excerpt: string | null;
	/** The publication date as stored (ISO), for <time datetime>. */
	published: string | null;
}

export function storySummary(story: Entry): StorySummary {
	return {
		slug: slugOf(story),
		title: text(story.data.title),
		excerpt: text(story.data.excerpt),
		published: text(story.data.published_at) ?? text(story.data.publishedAt),
	};
}

export interface EventSummary {
	slug: string;
	title: string | null;
	start: Date | null;
	venue: string | null;
	summary: string | null;
}

export function eventSummary(event: Entry): EventSummary {
	const iso = text(event.data.event_date);
	const start = iso ? new Date(iso) : null;
	return {
		slug: slugOf(event),
		title: text(event.data.title),
		start: start && !Number.isNaN(start.getTime()) ? start : null,
		venue: text(event.data.venue),
		summary: text(event.data.summary),
	};
}
