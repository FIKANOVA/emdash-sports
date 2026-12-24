/**
 * Channels, topics and the row shapes for the six storage collections
 * declared in emdash-plugin.jsonc (the manifest is the source of truth for
 * collection and index names; these types describe the rows inside them).
 */

/**
 * Topic ids are not fixed: the site lists them in the `topics` setting
 * (settings.ts). A topic is any id that setting accepts.
 */
export type Topic = string;

export const CHANNELS = ["email", "web_push"] as const;
export type Channel = (typeof CHANNELS)[number];

export function isChannel(v: unknown): v is Channel {
	return typeof v === "string" && (CHANNELS as readonly string[]).includes(v);
}

export interface Fan {
	id: string;
	email: string;
	verifiedAt: string | null;
	createdAt: string;
}

export interface Subscription {
	id: string;
	fanId: string;
	topic: Topic;
	channel: Channel;
	consentAt: string;
	subKey: string;
}

export function subKey(fanId: string, topic: Topic, channel: Channel): string {
	return `${fanId}:${topic}:${channel}`;
}

export type ConsentAction = "subscribe" | "unsubscribe" | "verify" | "global-unsubscribe";

export interface ConsentLogRow {
	id: string;
	fanId: string;
	action: ConsentAction;
	topic?: Topic;
	channel?: Channel;
	at: string;
}

/**
 * Stored, single-use tokens. Unsubscribe codes are not stored: they are
 * signed (unsubscribe.ts), so every email can carry one without a row.
 */
export type TokenPurpose = "double-opt-in" | "account-access" | "unsubscribe-email";

export interface VerificationToken {
	id: string;
	fanId: string;
	purpose: TokenPurpose;
	expiresAt: string;
	/** Double opt-in only: the subscriptions this confirmation adds. Rows
	 * from 0.1.x have none, because their subscriptions already exist. */
	topics?: Topic[];
	channels?: Channel[];
}

export interface PushSubscription {
	id: string;
	fanId: string;
	endpoint: string;
	p256dh: string;
	auth: string;
	createdAt: string;
}

/** `news-email` marks a news fan-out, so republishing an entry does not mail it twice. */
export type ReminderKind = "pre-kickoff" | "full-time-result" | "news-email";

export interface ReminderSend {
	id: string;
	fanId: string;
	refId: string;
	kind: ReminderKind;
	/** `reminderSendKey`, with `#2`, `#3`… for later attempts. */
	sendKey: string;
	/** Set only when the provider refused the email, so it may be tried again.
	 * A row without it was sent (or was cut off mid-send) and is never repeated. */
	failedAt?: string;
}

export function reminderSendKey(fanId: string, refId: string, kind: ReminderKind): string {
	return `${fanId}:${refId}:${kind}`;
}
