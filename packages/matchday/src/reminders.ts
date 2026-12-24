/**
 * The reminder sweep, shared by the `cron` hook and the `cron-trigger`
 * route (plugin.ts) so there is one implementation.
 *
 * What is sent, all from settings (settings.ts):
 *   - fixtures collection -> `fixtureTopic`: a pre-match reminder when
 *     kick-off is within `preMatchHours`, and a full-time result once the
 *     fixture is marked full time, if it kicked off within
 *     `resultWindowHours` (so a new subscriber is not mailed old results).
 *     When a team entry is marked `is_home_club`, only that club's matches
 *     count: a league's other fixtures share the collection;
 *   - events collection -> `eventTopic`: a reminder within `preMatchHours`
 *     of the start. Events have no result. A site that saved an empty
 *     `eventsCollection` has switched events off, and nothing is read.
 *
 * Every email ends with a signed one-click unsubscribe code or link.
 *
 * Only confirmed (double opt-in) email subscribers are mailed
 * (fans.ts `emailSubscribersForTopic`). Each (fan, entry, kind) goes out
 * once, and is tried again only when the provider refused it (deliver.ts),
 * so the sweep is safe to run as often as the site likes. The same sweep
 * picks up news emails that could not all be sent at publish (news.ts).
 *
 * One run may only do so much (budget.ts), so a run mails a batch, saves
 * where it got to, and the next one a minute later carries on. Once the whole
 * list has been seen, the sweep rests for 15 minutes.
 */

import type { PluginContext } from "emdash/plugin";
import {
	entryNames,
	homeClubNames,
	isOwnMatch,
	listEntries,
	teamNames,
	toEventNotice,
	toFixtureNotice,
	type ContentReader,
	type DateWindow,
	type EventNotice,
	type FixtureNotice,
	type TeamNames,
} from "./content";
import { withBudget } from "./budget";
import { CALLS_TO_SEND, DeliveryRun, messageKey, type BulkMessage, type Position } from "./deliver";
import { formatWhen } from "./format";
import { noteProgress, unfinishedNews } from "./news";
import { linkFor, readSettings, topicLabel, type MatchdayConfig } from "./settings";
import type { Topic } from "./topics";
import { signUnsubscribe, unsubscribeSecret } from "./unsubscribe";

const HOUR_MS = 60 * 60 * 1000;

/** Name of the recurring cron task that runs the sweep. */
export const SWEEP_TASK = "reminder-sweep";
/** Every minute, to carry on with a long list. Most runs find nothing due and stop after one read. */
export const SWEEP_SCHEDULE = "* * * * *";
/** Rest between complete sweeps. Under 15 minutes, for hosts that only run cron every 15. */
const REST_MS = 14 * 60 * 1000;
/** A queue older than this is read again, so a match called off since is dropped. */
const QUEUE_MS = 10 * 60 * 1000;
/** Calls to read the unsubscribe secret, including creating it the first time. */
const SECRET_CALLS = 3;
/** KV key for where the sweep has got to. */
export const SWEEP_STATE_KV = "sweep-state";

export interface SweepState {
	/** The next scheduled run does nothing before this time. */
	nextAt: string;
	/** What is still to be mailed. Missing once a sweep is complete. */
	queue?: SweepQueue;
}

/** Messages in order. The position is within the first one. */
interface SweepQueue extends Position {
	/** When these were read from the site, so changes there are picked up. */
	readAt: string;
	items: QueuedMessage[];
}

interface QueuedMessage {
	message: BulkMessage;
	/** For news: the note that says some fans are still owed it. */
	news?: { key: string; until: string };
}

/** One message that is due, before it is addressed to subscribers. */
export type DueReminder = BulkMessage;

/** Schedules the recurring sweep. Safe to repeat: the task is keyed by name. */
export async function scheduleSweep(ctx: PluginContext): Promise<void> {
	if (ctx.cron) await ctx.cron.schedule(SWEEP_TASK, { schedule: SWEEP_SCHEDULE });
}

/** Lets the next scheduled run start at once and read the site again, without losing its place. */
export async function carryOnSoon(ctx: PluginContext, now: number): Promise<void> {
	const state = await ctx.kv.get<SweepState>(SWEEP_STATE_KV);
	const queue = state?.queue ? { ...state.queue, readAt: new Date(0).toISOString() } : undefined;
	await ctx.kv.set(SWEEP_STATE_KV, { nextAt: new Date(now).toISOString(), ...(queue ? { queue } : {}) } satisfies SweepState);
}

function matchLabel(f: FixtureNotice): string {
	const home = f.home?.name ?? "TBC";
	const away = f.away?.name ?? "TBC";
	return `${home} v ${away}${f.competition ? ` (${f.competition})` : ""}`;
}

/** Pure: which pre-match and full-time messages are due for these fixtures at `now`. */
export function dueFixtureReminders(fixtures: readonly FixtureNotice[], config: MatchdayConfig, now: number): DueReminder[] {
	const due: DueReminder[] = [];
	const preMatchEnd = now + config.preMatchHours * HOUR_MS;
	const resultStart = now - config.resultWindowHours * HOUR_MS;
	for (const f of fixtures) {
		const label = matchLabel(f);
		const isUpcoming = f.status === "upcoming" || f.status === "live";
		const venue = f.venue ? ` at ${f.venue}` : "";
		if (isUpcoming && f.kickoff !== null && f.kickoff >= now && f.kickoff <= preMatchEnd) {
			due.push({
				refId: f.id,
				kind: "pre-kickoff",
				topic: config.fixtureTopic,
				subject: `Coming up: ${label}`,
				text: `${label} kicks off${venue} ${formatWhen(f.kickoffText, f.kickoff, config.timeZone)}.`,
			});
		}
		const resultTime = f.kickoff ?? f.updated;
		if (f.status === "ft" && resultTime !== null && resultTime >= resultStart && resultTime <= now) {
			const home = f.home?.name ?? "TBC";
			const away = f.away?.name ?? "TBC";
			const competition = f.competition ? ` (${f.competition})` : "";
			const text = f.score
				? `Full time${venue}: ${home} ${f.score.home}, ${away} ${f.score.away}${competition}.`
				: `Full time${venue}: ${home} v ${away}${competition}. The score will be on the website shortly.`;
			due.push({ refId: f.id, kind: "full-time-result", topic: config.fixtureTopic, subject: `Full time: ${label}`, text });
		}
	}
	return due;
}

/** Pure: which pre-event reminders are due at `now`. */
export function dueEventReminders(events: readonly EventNotice[], config: MatchdayConfig, now: number): DueReminder[] {
	const end = now + config.preMatchHours * HOUR_MS;
	return events
		.filter((e) => e.start !== null && e.start >= now && e.start <= end)
		.map((e) => ({
			refId: e.id,
			kind: "pre-kickoff" as const,
			topic: config.eventTopic,
			subject: `Coming up: ${e.title}`,
			text: `${e.title} starts${e.venue ? ` at ${e.venue}` : ""} ${formatWhen(e.startText, e.start, config.timeZone)}.`,
		}));
}

/**
 * The end of every reminder, result and news email: why the fan gets it and
 * a one-click way to stop it. The code unsubscribes this fan from this
 * topic only (unsubscribe.ts).
 */
export async function emailFooter(config: MatchdayConfig, secret: string, fanId: string, topic: Topic): Promise<string> {
	const code = await signUnsubscribe({ fanId, topic, channel: "email" }, secret);
	const link = linkFor(config.unsubscribeUrl, code);
	const label = topicLabel(config, topic);
	const how = link
		? `To stop these emails, open this link: ${link}`
		: `To stop these emails, enter this unsubscribe code on the club website.\nUnsubscribe code: ${code}`;
	return `\n\nYou are getting this because you signed up for ${label}.\n${how}`;
}

async function readCollection(
	ctx: PluginContext,
	content: ContentReader,
	collection: string | null,
	publishedOnly: boolean,
	window?: DateWindow,
) {
	// Switched off in settings: the site has no such collection.
	if (collection === null) return [];
	try {
		const { rows, truncated } = await listEntries(content, collection, publishedOnly, window);
		if (truncated) ctx.log.warn("matchday: too many entries to read them all", { collection, read: rows.length });
		return rows;
	} catch (err) {
		// A site without this collection (no events, say) is not an error.
		ctx.log.warn("matchday: could not read collection", { collection, err: String(err) });
		return [];
	}
}

/** Every message due now: events, matches, then news some fans are still owed. */
async function dueMessages(ctx: PluginContext, config: MatchdayConfig, now: number): Promise<QueuedMessage[]> {
	const content = ctx.content as unknown as ContentReader;
	const to = now + config.preMatchHours * HOUR_MS;
	const [fixtureRows, eventRows, teamRows, competitionRows] = await Promise.all([
		readCollection(ctx, content, config.fixturesCollection, config.publishedOnly, { field: "date", from: now - config.resultWindowHours * HOUR_MS, to }),
		readCollection(ctx, content, config.eventsCollection, config.publishedOnly, { field: "event_date", from: now, to }),
		readCollection(ctx, content, config.teamsCollection, false),
		readCollection(ctx, content, config.competitionsCollection, false),
	]);
	const names: TeamNames = teamNames(teamRows);
	const competitions = entryNames(competitionRows);
	const own = homeClubNames(teamRows);
	const fixtures = fixtureRows.map((row) => toFixtureNotice(row, names, competitions)).filter((match) => isOwnMatch(match, own));
	return [
		...dueEventReminders(eventRows.map(toEventNotice), config, now).map((message) => ({ message })),
		...dueFixtureReminders(fixtures, config, now).map((message) => ({ message })),
		...(await unfinishedNews(ctx, config, now)).map(({ message, key, until }) => ({ message, news: { key, until } })),
	];
}

/**
 * Runs one batch of the sweep, from where the last run stopped. Returns the
 * number of emails sent. With `onlyWhenDue` it respects the rest between
 * sweeps; the cron-trigger route runs at once.
 */
export async function runReminderSweep(
	plain: PluginContext,
	now: number = Date.now(),
	options: { onlyWhenDue?: boolean } = {},
): Promise<number> {
	const budget = withBudget(plain);
	const { ctx } = budget;
	if (!ctx.content) {
		ctx.log.warn("matchday: content:read is unavailable, skipping the reminder sweep");
		return 0;
	}
	if (!ctx.email) {
		ctx.log.warn("matchday: no email provider is configured, skipping the reminder sweep");
		return 0;
	}
	const state = await ctx.kv.get<SweepState>(SWEEP_STATE_KV);
	if (options.onlyWhenDue && state && now < Date.parse(state.nextAt)) return 0;

	const save = (rest: number, queue?: SweepQueue) =>
		ctx.kv.set(SWEEP_STATE_KV, { nextAt: new Date(now + rest).toISOString(), ...(queue ? { queue } : {}) } satisfies SweepState);
	const config = await readSettings(ctx.settings, ctx.site?.url);

	let queue = state?.queue;
	if (!queue || now - Date.parse(queue.readAt) > QUEUE_MS) {
		if (config.warnings.length > 0) ctx.log.warn(`matchday settings: ${config.warnings.join(" ")}`);
		const due = await dueMessages(ctx, config, now);
		const current = queue?.items[0];
		const place = current ? due.findIndex(({ message }) => messageKey(message) === messageKey(current.message)) : -1;
		queue = {
			readAt: new Date(now).toISOString(),
			items: due.slice(Math.max(place, 0)),
			cursor: place >= 0 ? queue?.cursor : undefined,
			pending: place >= 0 && queue?.pending === true,
		};
		if (queue.items.length > 0 && budget.left() < CALLS_TO_SEND + SECRET_CALLS) {
			// Reading a big site took the whole run. The next one sends.
			await save(0, queue);
			return 0;
		}
	}

	const run = new DeliveryRun(budget, now);
	if (queue.items.length > 0) {
		const secret = await unsubscribeSecret(ctx);
		let position: Position = { cursor: queue.cursor, pending: queue.pending };
		for (const [i, { message, news }] of queue.items.entries()) {
			const progress = await run.mail(message, (fanId) => emailFooter(config, secret, fanId, message.topic), position);
			if (news) await noteProgress(ctx, news, progress);
			if (progress.outcome !== "done") {
				const paused = progress.outcome === "paused";
				const { cursor, pending } = progress;
				await save(paused ? 0 : REST_MS, { readAt: queue.readAt, items: queue.items.slice(i), cursor, pending });
				// Versions before 0.3.0 scheduled the sweep every 15 minutes.
				if (paused) await scheduleSweep(ctx);
				return run.sent;
			}
			position = { pending: false };
		}
	}
	await save(REST_MS);
	return run.sent;
}
