// news.ts: emails a newly published news entry to its confirmed subscribers.
//
// The publish hook sends the first batch. The entry's id is kept in KV while
// fans are still owed the email, and the sweep (reminders.ts) carries on, so
// a long list, a daily allowance or an outage does not lose the rest.

import type { PluginContext } from "emdash/plugin";
import { withBudget } from "./budget";
import { newsSummary, type ContentRow } from "./content";
import { DeliveryRun, type BulkMessage, type Progress } from "./deliver";
import { carryOnSoon, emailFooter } from "./reminders";
import { readSettings, type MatchdayConfig } from "./settings";
import { unsubscribeSecret } from "./unsubscribe";

const UNFINISHED_PREFIX = "news-unfinished:";
/** After this long the news is old, so whoever is left is not mailed. */
const NEWS_WINDOW_HOURS = 48;
/** Stories one run looks at. Each costs a read. */
const STORIES_PER_RUN = 2;

/** A story some fans are still owed. */
export interface UnfinishedNews {
	key: string;
	until: string;
	message: BulkMessage;
}

function newsMessage(config: MatchdayConfig, entryId: string, content: Record<string, unknown>): BulkMessage {
	const { title, excerpt } = newsSummary(content);
	return { refId: entryId, kind: "news-email", topic: config.newsTopic, subject: `New post: ${title}`, text: excerpt };
}

/**
 * Drops the note once nobody is owed the story, and otherwise writes it
 * again: another run may have counted an email still being sent as sent, and
 * dropped the note, just before that email failed.
 */
export async function noteProgress(ctx: PluginContext, news: Pick<UnfinishedNews, "key" | "until">, progress: Progress): Promise<void> {
	if (progress.outcome === "done" && !progress.pending) await ctx.kv.delete(news.key);
	else await ctx.kv.set(news.key, { until: news.until });
}

/** The publish hook: mails a news entry, once per fan. Returns the number of emails sent now. */
export async function handleNewsPublished(
	event: { collection: string; content: Record<string, unknown> },
	plain: PluginContext,
	now: number = Date.now(),
): Promise<number> {
	const budget = withBudget(plain);
	const { ctx } = budget;
	const config = await readSettings(ctx.settings, ctx.site?.url);
	if (event.collection !== config.newsCollection) return 0;
	if (!ctx.email) {
		ctx.log.warn("matchday: no email provider is configured, skipping the news fan-out");
		return 0;
	}
	const entryId = typeof event.content.id === "string" ? event.content.id : null;
	if (!entryId) {
		ctx.log.warn("matchday: a published news entry had no id, skipping the news fan-out");
		return 0;
	}
	const news = {
		key: `${UNFINISHED_PREFIX}${entryId}`,
		until: new Date(now + NEWS_WINDOW_HOURS * 60 * 60 * 1000).toISOString(),
	};
	// Noted before the first email, so a stopped Worker does not lose the rest.
	await ctx.kv.set(news.key, { until: news.until });
	const secret = await unsubscribeSecret(ctx);
	const run = new DeliveryRun(budget, now);
	const progress = await run.mail(newsMessage(config, entryId, event.content), (fanId) => emailFooter(config, secret, fanId, config.newsTopic));
	await noteProgress(ctx, news, progress);
	if (progress.outcome === "paused") await carryOnSoon(ctx, now);
	return run.sent;
}

/** Part of the sweep: stories that still owe someone an email. */
export async function unfinishedNews(ctx: PluginContext, config: MatchdayConfig, now: number): Promise<UnfinishedNews[]> {
	if (!ctx.content) return [];
	const out: UnfinishedNews[] = [];
	for (const { key, value } of (await ctx.kv.list(UNFINISHED_PREFIX)).slice(0, STORIES_PER_RUN)) {
		const until = String((value as { until?: unknown } | null)?.until ?? "");
		const entryId = key.slice(UNFINISHED_PREFIX.length);
		const entry = now < Date.parse(until) ? ((await ctx.content.get(config.newsCollection, entryId)) as ContentRow | null) : null;
		// Too old, taken down or deleted: nobody else should hear about it.
		if (!entry || entry.status !== "published") await ctx.kv.delete(key);
		else out.push({ key, until, message: newsMessage(config, entryId, { ...entry }) });
	}
	return out;
}
