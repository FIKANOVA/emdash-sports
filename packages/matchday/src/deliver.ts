// deliver.ts: sends one bulk email per fan and entry, and tries again when
// the email provider refuses it.
//
// Every attempt claims its own `reminder_sends` row before sending, so two
// sweeps that race never send the same attempt twice. An attempt is only
// repeated when the provider reported a failure. If the Worker stops halfway
// through a send, nobody knows whether the email left, so it is not repeated.

import type { PluginContext } from "emdash/plugin";
import { isUniqueViolation, type StorageCollection } from "./storage";
import { reminderSendKey, type ReminderKind, type ReminderSend } from "./topics";

const HOUR_MS = 60 * 60 * 1000;

/**
 * Hours to wait after each failed attempt. Together they outlast a provider's
 * 24-hour allowance, so a fan who missed out today is reached tomorrow.
 */
export const RETRY_HOURS = [1, 4, 12, 24] as const;
export const MAX_ATTEMPTS = RETRY_HOURS.length + 1;

/** This many failures in a row means the provider is the problem, not the addresses. */
export const FAILURES_BEFORE_STOP = 5;

/** `done`: sent, or given up on. `pending`: still owed, so look again later. */
export type Delivery = "sent" | "done" | "pending";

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

/** One run over a list of fans. It stops for good once the provider looks down. */
export class DeliveryRun {
	stopped = false;
	sent = 0;
	private failuresInARow = 0;

	constructor(
		private readonly ctx: PluginContext,
		private readonly now: number = Date.now(),
	) {}

	/** Which attempt may go out now, or the answer when none may. */
	private async nextAttempt(key: string): Promise<number | "done" | "pending"> {
		for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
			const found = await sendsStore(this.ctx).query({ where: { sendKey: attemptKey(key, attempt) }, limit: 1 });
			const row = found.items[0]?.data;
			if (!row) return attempt;
			if (!row.failedAt) return "done";
			const wait = RETRY_HOURS[attempt - 1];
			if (wait === undefined) return "done";
			// Only the newest failure sets the wait: a later attempt may already exist.
			const next = await sendsStore(this.ctx).query({ where: { sendKey: attemptKey(key, attempt + 1) }, limit: 1 });
			if (!next.items[0] && this.now < Date.parse(row.failedAt) + wait * HOUR_MS) return "pending";
		}
		return "done";
	}

	async deliver(
		to: { fanId: string; refId: string; kind: ReminderKind },
		message: () => Promise<{ to: string; subject: string; text: string }>,
	): Promise<Delivery> {
		if (this.stopped || !this.ctx.email) return "pending";
		const key = reminderSendKey(to.fanId, to.refId, to.kind);
		const attempt = await this.nextAttempt(key);
		if (typeof attempt === "string") return attempt;

		const row: ReminderSend = { id: crypto.randomUUID(), ...to, sendKey: attemptKey(key, attempt) };
		try {
			await sendsStore(this.ctx).put(row.id, row);
		} catch (err) {
			// Another run has this attempt. It may still fail, so look again later.
			if (isUniqueViolation(err)) return "pending";
			throw err;
		}

		try {
			await this.ctx.email.send(await message());
		} catch (err) {
			return this.failed(row, attempt, err);
		}
		this.failuresInARow = 0;
		this.sent += 1;
		return "sent";
	}

	private async failed(row: ReminderSend, attempt: number, err: unknown): Promise<Delivery> {
		if (isNotConfigured(err)) {
			// Nothing was tried, so this does not count against the fan.
			await sendsStore(this.ctx).delete(row.id);
			this.stopped = true;
			this.ctx.log.warn("matchday: no email provider is configured, so nothing was sent");
			return "pending";
		}
		await sendsStore(this.ctx).put(row.id, { ...row, failedAt: new Date(this.now).toISOString() });
		// The address is left out of the log on purpose.
		this.ctx.log.warn("matchday: failed to send an email", { refId: row.refId, kind: row.kind, attempt, err: withoutAddresses(err) });
		this.failuresInARow += 1;
		if (this.failuresInARow >= FAILURES_BEFORE_STOP) {
			this.stopped = true;
			this.ctx.log.warn("matchday: the email provider keeps refusing, so the rest will wait for the next sweep");
		}
		return attempt >= MAX_ATTEMPTS ? "done" : "pending";
	}
}

/** Providers sometimes repeat the recipient in their error. */
export function withoutAddresses(err: unknown): string {
	return String(err).replace(/[^\s<>"'@]+@[^\s<>"'@]+/g, "[address]");
}
