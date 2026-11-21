/**
 * Fixed vocabularies for topics/channels, and the storage row shapes
 * for all six declared collections (emdash-plugin.jsonc is the source
 * of truth for collection/index names — these types describe the row
 * shape stored inside them, not the storage config itself).
 */

export const TOPICS = [
	"squads",
	"competitions",
	"news",
	"events",
	"store_drops",
	"membership_ticket_reminders",
] as const;
export type Topic = (typeof TOPICS)[number];

export const CHANNELS = ["email", "web_push"] as const;
export type Channel = (typeof CHANNELS)[number];

export function isTopic(v: unknown): v is Topic {
	return typeof v === "string" && (TOPICS as readonly string[]).includes(v);
}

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

export type TokenPurpose = "double-opt-in" | "account-access" | "unsubscribe";

export interface VerificationToken {
	id: string;
	fanId: string;
	purpose: TokenPurpose;
	expiresAt: string;
	/** Only set for `"unsubscribe"`-purpose tokens: which (topic, channel)
	 * pair the link should remove. Absent for double-opt-in/account-access. */
	topic?: Topic;
	channel?: Channel;
}

export interface PushSubscription {
	id: string;
	fanId: string;
	endpoint: string;
	p256dh: string;
	auth: string;
	createdAt: string;
}

export type ReminderKind = "pre-kickoff" | "full-time-result";

export interface ReminderSend {
	id: string;
	fanId: string;
	refId: string;
	kind: ReminderKind;
	sendKey: string;
}

export function reminderSendKey(fanId: string, refId: string, kind: ReminderKind): string {
	return `${fanId}:${refId}:${kind}`;
}
