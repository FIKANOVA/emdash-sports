// news.ts: emails a newly published news entry to its confirmed subscribers,
// and finishes the job in later sweeps when the provider could not take it all.
//
// The entry's id is kept in KV while fans are still owed the email, so a
// daily allowance, an outage or a stopped Worker does not lose the rest.

import type { PluginContext } from "emdash/plugin";
import { newsSummary, type ContentRow } from "./content";
import { DeliveryRun } from "./deliver";
import { emailSubscribersForTopic } from "./fans";
import { emailFooter } from "./reminders";
import { readSettings, type MatchdayConfig } from "./settings";
import { unsubscribeSecret } from "./unsubscribe";

const UNFINISHED_PREFIX = "news-unfinished:";
/** After this long the news is old, so whoever is left is not mailed. */
const NEWS_WINDOW_HOURS = 48;

/** Mails one entry to everyone still owed it. Returns true when nobody is left. */
async function mailNews(
	ctx: PluginContext,
	config: MatchdayConfig,
	secret: string,
	run: DeliveryRun,
	entryId: string,
	content: Record<string, unknown>,
): Promise<boolean> {
	const { title, excerpt } = newsSummary(content);
	let finished = true;
	for (const { fanId, email } of await emailSubscribersForTopic(ctx, config.newsTopic)) {
		const result = await run.deliver({ fanId, refId: entryId, kind: "news-email" }, async () => ({
			to: email,
			subject: `New post: ${title}`,
			text: excerpt + (await emailFooter(config, secret, fanId, config.newsTopic)),
		}));
		if (result === "pending") finished = false;
		if (run.stopped) return false;
	}
	return finished;
}

/** The publish hook: mails a news entry, once per fan. Returns the number of emails sent. */
export async function handleNewsPublished(
	event: { collection: string; content: Record<string, unknown> },
	ctx: PluginContext,
	now: number = Date.now(),
): Promise<number> {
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
	const key = `${UNFINISHED_PREFIX}${entryId}`;
	const until = new Date(now + NEWS_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
	// Noted before the first email, so a long list survives a stopped Worker.
	await ctx.kv.set(key, { until });
	const run = new DeliveryRun(ctx, now);
	const finished = await mailNews(ctx, config, await unsubscribeSecret(ctx), run, entryId, event.content);
	if (finished) await ctx.kv.delete(key);
	return run.sent;
}

/** Part of the sweep: carries on with news emails that were not all sent. */
export async function retryNews(ctx: PluginContext, config: MatchdayConfig, secret: string, run: DeliveryRun, now: number): Promise<void> {
	if (!ctx.content) return;
	for (const { key, value } of await ctx.kv.list(UNFINISHED_PREFIX)) {
		if (run.stopped) return;
		const until = Date.parse(String((value as { until?: unknown } | null)?.until ?? ""));
		if (!(now < until)) {
			await ctx.kv.delete(key);
			continue;
		}
		const entryId = key.slice(UNFINISHED_PREFIX.length);
		const entry = (await ctx.content.get(config.newsCollection, entryId)) as ContentRow | null;
		// Taken down or deleted since: nobody else should hear about it.
		if (!entry || entry.status !== "published" || (await mailNews(ctx, config, secret, run, entryId, { ...entry }))) {
			await ctx.kv.delete(key);
		}
	}
}
