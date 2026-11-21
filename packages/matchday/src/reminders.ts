/**
 * `runReminderSweep` — the core reminder logic, shared by the `cron`
 * hook and the `cron-trigger` route (see plugin.ts) so there is
 * exactly one implementation, per the spec's requirement.
 *
 * Topic mapping (documented, since the spec left this to judgment):
 *   - `events` collection rows      -> topic "events"        (pre-kickoff only;
 *     an events-collection row is a ticketed event, not a competitive
 *     fixture, so it has no full-time result to report)
 *   - `fixtures_results` collection -> topic "competitions"   (both
 *     pre-kickoff AND full-time-result reminders). "competitions" reads
 *     more naturally than "squads" for "your team's match is coming up
 *     / here's the final score" copy that isn't specific to one squad;
 *     "squads" is left for a future squad-specific subscription feature
 *     this milestone doesn't build.
 *
 * Pre-kickoff window: next 24 hours from "now" (documented per spec's
 * "pick a reasonable window"). A fixture/event already inside that
 * window keeps re-qualifying every sweep run until reminder_sends'
 * sendKey dedup blocks the repeat send — that's the mechanism, not a
 * bug: the sweep is meant to be safe to run as often as the host likes.
 */

import type { PluginContext } from "emdash/plugin";
import { isUniqueViolation, type StorageCollection } from "./storage";
import { emailSubscribersForTopic } from "./fans";
import type { ReminderKind, ReminderSend } from "./topics";
import { reminderSendKey } from "./topics";

const PRE_KICKOFF_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

const FINISHED_STATUSES = new Set(["ft", "completed", "full-time"]);

/** Normalises a `fixtures_results.match_status` value the same way
 * emdash-sports/src/plugin.ts's `toStatus()` does, but we only need
 * the "is this finished" boolean here. */
function isFinishedStatus(raw: unknown): boolean {
	return FINISHED_STATUSES.has(String(raw ?? "").toLowerCase());
}

function teamName(ref: unknown): string {
	if (!ref) return "TBC";
	if (typeof ref === "string") return ref;
	if (typeof ref === "object" && ref !== null) {
		const r = ref as Record<string, unknown>;
		return String(r.name ?? r.id ?? r.slug ?? "TBC");
	}
	return "TBC";
}

function reminderSendsStore(ctx: PluginContext): StorageCollection<ReminderSend> {
	return (ctx.storage as unknown as { reminder_sends: StorageCollection<ReminderSend> }).reminder_sends;
}

/** Attempts to claim a (fanId, refId, kind) reminder send by inserting
 * the dedup row first. Returns `true` if this call is the one that
 * gets to actually send (the `put` succeeded / no prior row existed);
 * `false` if someone/something already sent this exact reminder —
 * same atomicity pattern as ticket scans (`isUniqueViolation` on a
 * unique-indexed put, see `tickets/scan.test.ts`). */
async function claimReminderSend(
	ctx: PluginContext,
	fanId: string,
	refId: string,
	kind: ReminderKind,
): Promise<boolean> {
	const store = reminderSendsStore(ctx);
	const key = reminderSendKey(fanId, refId, kind);

	// Belt-and-braces existence check before the write (avoids a noisy
	// thrown-and-caught exception on the common "already sent" path);
	// the unique-index put below is still the actual correctness
	// guarantee if two sweep runs race past this check simultaneously.
	const existing = await store.query({ where: { sendKey: key }, limit: 1 });
	if (existing.items[0]) return false;

	const id = crypto.randomUUID();
	try {
		await store.put(id, { id, fanId, refId, kind, sendKey: key });
		return true;
	} catch (err) {
		if (isUniqueViolation(err)) return false;
		throw err;
	}
}

interface EventRow {
	id: string;
	data: {
		title?: string;
		event_date?: string | null;
		venue?: string | null;
	};
}

interface FixtureRow {
	id: string;
	data: {
		date?: string | null;
		match_status?: string;
		competition?: string | null;
		venue?: string | null;
		home_team?: unknown;
		away_team?: unknown;
		home_score?: number | string | null;
		away_score?: number | string | null;
	};
}

async function sendReminderEmail(
	ctx: PluginContext,
	to: string,
	subject: string,
	text: string,
): Promise<void> {
	if (!ctx.email) {
		ctx.log.warn("emdash-matchday: email:send capability unavailable, skipping reminder email");
		return;
	}
	try {
		await ctx.email.send({ to, subject, text });
	} catch (err) {
		ctx.log.warn("emdash-matchday: failed to send reminder email", { to, err: String(err) });
	}
}

/** Runs one full reminder sweep: pre-kickoff reminders for `events` +
 * `fixtures_results` rows inside the next 24h, and full-time-result
 * sends for newly-finished `fixtures_results` rows. Returns the count
 * of reminders actually sent (new, not deduped). */
export async function runReminderSweep(ctx: PluginContext): Promise<number> {
	if (!ctx.content) {
		ctx.log.warn("emdash-matchday: content:read capability unavailable, skipping reminder sweep");
		return 0;
	}

	let sent = 0;
	const now = Date.now();
	const windowEnd = now + PRE_KICKOFF_WINDOW_MS;

	// -- Pre-kickoff: events collection (topic "events") --------------------
	const eventsResult = await ctx.content.list("events", { limit: 500 });
	const eventRows = eventsResult.items as unknown as EventRow[];
	const eventSubscribers = await emailSubscribersForTopic(ctx, "events");

	for (const row of eventRows) {
		const dateStr = row.data.event_date;
		if (!dateStr) continue;
		const t = Date.parse(dateStr);
		if (!Number.isFinite(t)) continue;
		if (t < now || t > windowEnd) continue; // not in the next-24h window

		for (const subscriber of eventSubscribers) {
			const claimed = await claimReminderSend(ctx, subscriber.fanId, row.id, "pre-kickoff");
			if (!claimed) continue;
			const title = row.data.title ?? "an upcoming event";
			const venue = row.data.venue ? ` at ${row.data.venue}` : "";
			await sendReminderEmail(
				ctx,
				subscriber.email,
				`Reminder: ${title}`,
				`${title} is coming up${venue}. Kick-off: ${dateStr}.`,
			);
			sent += 1;
		}
	}

	// -- fixtures_results: pre-kickoff + full-time-result (topic "competitions") --
	const fixturesResult = await ctx.content.list("fixtures_results", { limit: 500 });
	const fixtureRows = fixturesResult.items as unknown as FixtureRow[];
	const competitionSubscribers = await emailSubscribersForTopic(ctx, "competitions");

	for (const row of fixtureRows) {
		const home = teamName(row.data.home_team);
		const away = teamName(row.data.away_team);
		const competition = row.data.competition ?? "";
		const label = `${home} v ${away}${competition ? ` — ${competition}` : ""}`;

		// Pre-kickoff.
		const dateStr = row.data.date;
		if (dateStr) {
			const t = Date.parse(dateStr);
			if (Number.isFinite(t) && t >= now && t <= windowEnd) {
				for (const subscriber of competitionSubscribers) {
					const claimed = await claimReminderSend(ctx, subscriber.fanId, row.id, "pre-kickoff");
					if (!claimed) continue;
					const venue = row.data.venue ? ` at ${row.data.venue}` : "";
					await sendReminderEmail(
						ctx,
						subscriber.email,
						`Reminder: ${label}`,
						`${label} is coming up${venue}. Kick-off: ${dateStr}.`,
					);
					sent += 1;
				}
			}
		}

		// Full-time result.
		if (isFinishedStatus(row.data.match_status)) {
			for (const subscriber of competitionSubscribers) {
				const claimed = await claimReminderSend(ctx, subscriber.fanId, row.id, "full-time-result");
				if (!claimed) continue;
				const homeScore = row.data.home_score ?? "?";
				const awayScore = row.data.away_score ?? "?";
				await sendReminderEmail(
					ctx,
					subscriber.email,
					`Full time: ${label}`,
					`Final score — ${home} ${homeScore} - ${awayScore} ${away}.`,
				);
				sent += 1;
			}
		}
	}

	return sent;
}
