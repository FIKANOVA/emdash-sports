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
 */

import type { PluginContext } from "emdash/plugin";
import {
	entryNames,
	homeClubNames,
	isOwnMatch,
	listAll,
	teamNames,
	toEventNotice,
	toFixtureNotice,
	type ContentReader,
	type EventNotice,
	type FixtureNotice,
	type TeamNames,
} from "./content";
import { DeliveryRun } from "./deliver";
import { emailSubscribersForTopic } from "./fans";
import { formatWhen } from "./format";
import { retryNews } from "./news";
import { linkFor, readSettings, topicLabel, type MatchdayConfig } from "./settings";
import type { ReminderKind, Topic } from "./topics";
import { signUnsubscribe, unsubscribeSecret } from "./unsubscribe";

const HOUR_MS = 60 * 60 * 1000;

/** One message that is due, before it is addressed to subscribers. */
export interface DueReminder {
	refId: string;
	kind: ReminderKind;
	topic: Topic;
	subject: string;
	text: string;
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

async function readCollection(ctx: PluginContext, content: ContentReader, collection: string | null, publishedOnly: boolean) {
	// Switched off in settings: the site has no such collection.
	if (collection === null) return [];
	try {
		return await listAll(content, collection, publishedOnly);
	} catch (err) {
		// A site without this collection (no events, say) is not an error.
		ctx.log.warn("matchday: could not read collection", { collection, err: String(err) });
		return [];
	}
}

/** Runs one sweep. Returns the number of emails sent (not counting deduplicated ones). */
export async function runReminderSweep(ctx: PluginContext, now: number = Date.now()): Promise<number> {
	if (!ctx.content) {
		ctx.log.warn("matchday: content:read is unavailable, skipping the reminder sweep");
		return 0;
	}
	if (!ctx.email) {
		ctx.log.warn("matchday: no email provider is configured, skipping the reminder sweep");
		return 0;
	}
	const config = await readSettings(ctx.settings, ctx.site?.url);
	for (const warning of config.warnings) ctx.log.warn(`matchday settings: ${warning}`);
	const content = ctx.content as unknown as ContentReader;

	const [fixtureRows, eventRows, teamRows, competitionRows] = await Promise.all([
		readCollection(ctx, content, config.fixturesCollection, config.publishedOnly),
		readCollection(ctx, content, config.eventsCollection, config.publishedOnly),
		readCollection(ctx, content, config.teamsCollection, false),
		readCollection(ctx, content, config.competitionsCollection, false),
	]);
	const names: TeamNames = teamNames(teamRows);
	const competitions = entryNames(competitionRows);
	const own = homeClubNames(teamRows);
	const due = [
		...dueEventReminders(eventRows.map(toEventNotice), config, now),
		...dueFixtureReminders(
			fixtureRows.map((row) => toFixtureNotice(row, names, competitions)).filter((match) => isOwnMatch(match, own)),
			config,
			now,
		),
	];
	const secret = await unsubscribeSecret(ctx);
	const run = new DeliveryRun(ctx, now);
	const subscribersByTopic = new Map<Topic, Array<{ fanId: string; email: string }>>();
	for (const message of due) {
		if (run.stopped) break;
		let subscribers = subscribersByTopic.get(message.topic);
		if (!subscribers) {
			subscribers = await emailSubscribersForTopic(ctx, message.topic);
			subscribersByTopic.set(message.topic, subscribers);
		}
		for (const { fanId, email } of subscribers) {
			if (run.stopped) break;
			await run.deliver({ fanId, refId: message.refId, kind: message.kind }, async () => ({
				to: email,
				subject: message.subject,
				text: message.text + (await emailFooter(config, secret, fanId, message.topic)),
			}));
		}
	}
	await retryNews(ctx, config, secret, run, now);
	return run.sent;
}
