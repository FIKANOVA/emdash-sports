// deliver.ts: sends one bulk email per fan and entry, in batches small enough
// for one run (budget.ts), and tries again when the provider refuses it.
//
// Every attempt claims its own `reminder_sends` row before sending, so two
// runs that race never send the same attempt twice. An attempt is only
// repeated when the provider reported a failure. If the Worker stops halfway
// through a batch, nobody knows which emails left, so none is repeated.

import type { PluginContext } from "emdash/plugin";
import type { Budget } from "./budget";
import { emailSubscribersForTopic, type Subscriber, type SubscriberPage } from "./fans";
import { isUniqueViolation, type StorageCollection } from "./storage";
import { reminderSendKey, type ReminderKind, type ReminderSend, type Topic } from "./topics";

const HOUR_MS = 60 * 60 * 1000;

/**
 * Hours to wait after each failed attempt. Together they outlast a provider's
 * 24-hour allowance, so a fan who missed out today is reached tomorrow.
 */
export const RETRY_HOURS = [1, 4, 12, 24] as const;
export const MAX_ATTEMPTS = RETRY_HOURS.length + 1;

/** This many failures in a row means the provider is the problem, not the addresses. */
export const FAILURES_BEFORE_STOP = 5;

/** Calls kept back so a run can always save where it got to. */
const CALLS_TO_FINISH = 4;
/** Calls around a batch: claim it, note failures, give back what was not tried. */
const CALLS_PER_BATCH = 3;
/** Calls to read a page of fans and what they were sent, at most. */
const CALLS_PER_PAGE = 5;
/** Calls a run needs in hand to send at least one email. */
export const CALLS_TO_SEND = CALLS_PER_PAGE + CALLS_PER_BATCH + CALLS_TO_FINISH + 1;
/** EmDash stops a run after 30 seconds, so start no more emails after this. */
const SENDING_MS = 15_000;
/** Keys in one query. D1 allows 100 parameters, and a query returns 100 rows. */
const KEYS_PER_QUERY = 90;

/** One message for everyone subscribed to a topic. */
export interface BulkMessage {
	refId: string;
	kind: ReminderKind;
	topic: Topic;
	subject: string;
	text: string;
}

export function messageKey(message: Pick<BulkMessage, "refId" | "kind">): string {
	return `${message.kind}:${message.refId}`;
}

/** Where a message has got to in its list of fans. */
export interface Position {
	cursor?: string;
	/** Someone further up the list is still owed another attempt. */
	pending: boolean;
}

export interface Progress extends Position {
	/** `done`: the whole list was seen. `paused`: out of room for this run. `stopped`: the provider looks down. */
	outcome: "done" | "paused" | "stopped";
}

function sendsStore(ctx: PluginContext): StorageCollection<ReminderSend> {
	return (ctx.storage as unknown as { reminder_sends: StorageCollection<ReminderSend> }).reminder_sends;
}

function attemptKey(key: string, attempt: number): string {
	return attempt === 1 ? key : `${key}#${attempt}`;
}

/** EmDash's own errors for a site with no provider. Only the message survives the sandbox. */
function isNotConfigured(err: unknown): boolean {
	return /no email provider is|email is not configured/i.test(String(err));
}

/** Pure: which attempt may go out now, or the answer when none may. */
function nextAttempt(rows: ReadonlyMap<string, ReminderSend>, key: string, now: number): number | "done" | "pending" {
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
		const row = rows.get(attemptKey(key, attempt));
		if (!row) return attempt;
		if (!row.failedAt) return "done";
		const wait = RETRY_HOURS[attempt - 1];
		if (wait === undefined) return "done";
		// Only the newest failure sets the wait: a later attempt may already exist.
		if (!rows.has(attemptKey(key, attempt + 1)) && now < Date.parse(row.failedAt) + wait * HOUR_MS) return "pending";
	}
	return "done";
}

/** One run's sending. It stops for good once the provider looks down. */
export class DeliveryRun {
	stopped = false;
	sent = 0;
	private failuresInARow = 0;
	private readonly startedAt = Date.now();
	private readonly pages = new Map<string, SubscriberPage>();

	constructor(
		private readonly budget: Budget,
		private readonly now: number = Date.now(),
	) {}

	private get ctx(): PluginContext {
		return this.budget.ctx;
	}

	/** Mails one message to its subscribers, from a position, for as long as this run has room. */
	async mail(message: BulkMessage, footer: (fanId: string) => Promise<string>, from: Position = { pending: false }): Promise<Progress> {
		let { cursor, pending } = from;
		do {
			if (this.budget.left() < CALLS_TO_SEND) return { outcome: "paused", cursor, pending };
			const page = await this.subscribers(message.topic, cursor);
			const result = await this.batch(message, page.fans, footer);
			if (this.stopped) return { outcome: "stopped", cursor, pending };
			if (!result.complete) return { outcome: "paused", cursor, pending };
			pending ||= result.pending;
			cursor = page.cursor;
		} while (cursor);
		return { outcome: "done", pending };
	}

	/** Several messages often go to the same list, so a page is read once. */
	private async subscribers(topic: Topic, cursor: string | undefined): Promise<SubscriberPage> {
		const key = `${topic}\u0000${cursor ?? ""}`;
		const known = this.pages.get(key);
		if (known) return known;
		const page = await emailSubscribersForTopic(this.ctx, topic, cursor);
		this.pages.set(key, page);
		return page;
	}

	private async readRows(keys: string[], rows: Map<string, ReminderSend>): Promise<void> {
		for (let i = 0; i < keys.length; i += KEYS_PER_QUERY) {
			const part = keys.slice(i, i + KEYS_PER_QUERY);
			const found = await sendsStore(this.ctx).query({ where: { sendKey: { in: part } }, limit: 100 });
			for (const { data } of found.items) rows.set(data.sendKey, data);
		}
	}

	private async batch(
		message: BulkMessage,
		fans: readonly Subscriber[],
		footer: (fanId: string) => Promise<string>,
	): Promise<{ complete: boolean; pending: boolean }> {
		if (fans.length === 0) return { complete: true, pending: false };
		const keyOf = (fan: Subscriber) => reminderSendKey(fan.fanId, message.refId, message.kind);
		const rows = new Map<string, ReminderSend>();
		await this.readRows(fans.map(keyOf), rows);
		const later = fans.map(keyOf).filter((key) => rows.get(key)?.failedAt);
		await this.readRows(later.flatMap((key) => RETRY_HOURS.map((_, i) => attemptKey(key, i + 2))), rows);

		let pending = false;
		const ready: Array<{ fan: Subscriber; attempt: number }> = [];
		for (const fan of fans) {
			const attempt = nextAttempt(rows, keyOf(fan), this.now);
			if (attempt === "pending") pending = true;
			else if (attempt !== "done") ready.push({ fan, attempt });
		}
		if (ready.length === 0) return { complete: true, pending };

		const room = this.budget.left() - CALLS_PER_BATCH - CALLS_TO_FINISH;
		const claimed = ready.slice(0, Math.max(0, room)).map(({ fan, attempt }) => ({
			fan,
			attempt,
			row: {
				id: crypto.randomUUID(),
				fanId: fan.fanId,
				refId: message.refId,
				kind: message.kind,
				sendKey: attemptKey(keyOf(fan), attempt),
			} satisfies ReminderSend,
		}));
		if (claimed.length === 0) return { complete: false, pending };
		try {
			await sendsStore(this.ctx).putMany(claimed.map(({ row }) => ({ id: row.id, data: row })));
		} catch (err) {
			// Another run is sending to some of these. Look again next time.
			if (isUniqueViolation(err)) return { complete: true, pending: true };
			throw err;
		}

		const failed: ReminderSend[] = [];
		const untried: string[] = [];
		let reason: unknown;
		for (const { fan, attempt, row } of claimed) {
			if (this.stopped || Date.now() - this.startedAt > SENDING_MS) {
				untried.push(row.id);
				continue;
			}
			try {
				await this.ctx.email!.send({ to: fan.email, subject: message.subject, text: message.text + (await footer(fan.fanId)) });
				this.sent += 1;
				this.failuresInARow = 0;
			} catch (err) {
				reason = err;
				if (isNotConfigured(err)) {
					// Nothing was tried, so this does not count against the fan.
					untried.push(row.id);
					this.stopped = true;
					continue;
				}
				failed.push({ ...row, failedAt: new Date(this.now).toISOString() });
				if (attempt < MAX_ATTEMPTS) pending = true;
				this.failuresInARow += 1;
				if (this.failuresInARow >= FAILURES_BEFORE_STOP) this.stopped = true;
			}
		}
		if (failed.length > 0) await sendsStore(this.ctx).putMany(failed.map((row) => ({ id: row.id, data: row })));
		if (untried.length > 0) await sendsStore(this.ctx).deleteMany(untried);
		if (reason !== undefined) this.report(message, failed.length, reason);
		return { complete: untried.length === 0 && claimed.length === ready.length, pending };
	}

	/** One warning for the batch, since each log line is a call. Addresses are left out on purpose. */
	private report(message: BulkMessage, failed: number, reason: unknown): void {
		if (isNotConfigured(reason)) {
			this.ctx.log.warn("matchday: no email provider is configured, so nothing was sent");
			return;
		}
		const next = this.stopped ? "the email provider keeps refusing, so the rest will wait" : "failed to send some emails";
		this.ctx.log.warn(`matchday: ${next}`, { refId: message.refId, kind: message.kind, failed, err: withoutAddresses(reason) });
	}
}

/** Providers sometimes repeat the recipient in their error. */
export function withoutAddresses(err: unknown): string {
	return String(err).replace(/[^\s<>"'@]+@[^\s<>"'@]+/g, "[address]");
}
