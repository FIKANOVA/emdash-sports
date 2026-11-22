// input.ts: validation for route input. Public routes face the internet,
// so every field is checked here before a handler sees it. Plain functions
// rather than a schema library keep the sandboxed bundle small.

import { CHANNELS, isChannel, type Channel, type Topic } from "./topics";

export class InputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InputError";
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(input: unknown): Record<string, unknown> {
	return isRecord(input) ? input : {};
}

// Deliberately simple: one @, no spaces, a dot in the domain. The real check
// is the confirmation email.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function requireEmail(value: unknown, field = "email"): string {
	if (typeof value !== "string") throw new InputError(`${field} is required.`);
	const email = value.trim();
	if (email.length > 254 || !EMAIL.test(email)) throw new InputError(`${field} is not a valid email address.`);
	return email;
}

export function requireText(value: unknown, field: string, max = 256, min = 1): string {
	if (typeof value !== "string" || value.length < min) {
		throw new InputError(min > 1 ? `${field} must be at least ${min} characters.` : `${field} is required.`);
	}
	if (value.length > max) throw new InputError(`${field} is too long.`);
	return value;
}

function optionalText(value: unknown, field: string, max = 256): string | undefined {
	if (value === undefined || value === null || value === "") return undefined;
	return requireText(value, field, max);
}

export function parseTopicList(value: unknown, allowed: readonly string[], field = "topics", allowEmpty = false): Topic[] {
	if (!Array.isArray(value)) throw new InputError(`${field} must be a list.`);
	const out: Topic[] = [];
	for (const item of value) {
		if (typeof item !== "string" || !allowed.includes(item)) {
			throw new InputError(`${field}: "${String(item)}" is not a topic on this site. Topics: ${allowed.join(", ")}.`);
		}
		if (!out.includes(item)) out.push(item);
	}
	if (!allowEmpty && out.length === 0) throw new InputError(`${field} must name at least one topic.`);
	return out;
}

export function parseChannelList(value: unknown, field = "channels", allowEmpty = false): Channel[] {
	if (!Array.isArray(value)) throw new InputError(`${field} must be a list.`);
	const out: Channel[] = [];
	for (const item of value) {
		if (!isChannel(item)) throw new InputError(`${field}: "${String(item)}" is not a channel. Channels: ${CHANNELS.join(", ")}.`);
		if (!out.includes(item)) out.push(item);
	}
	if (!allowEmpty && out.length === 0) throw new InputError(`${field} must name at least one channel.`);
	return out;
}

export interface SubscribeInput {
	email: string;
	topics: Topic[];
	channels: Channel[];
}

export function parseSubscribe(input: unknown, topics: readonly string[]): SubscribeInput {
	const r = record(input);
	return { email: requireEmail(r.email), topics: parseTopicList(r.topics, topics), channels: parseChannelList(r.channels) };
}

export function parseToken(input: unknown): { token: string } {
	return { token: requireText(record(input).token, "token", 128) };
}

export interface UnsubscribeInput {
	token?: string;
	email?: string;
	topic?: Topic;
	channel?: Channel;
}

export function parseUnsubscribe(input: unknown, topics: readonly string[]): UnsubscribeInput {
	const r = record(input);
	const out: UnsubscribeInput = {};
	const token = optionalText(r.token, "token", 256);
	if (token) out.token = token;
	if (r.email !== undefined && r.email !== null && r.email !== "") out.email = requireEmail(r.email);
	const topic = optionalText(r.topic, "topic", 40);
	if (topic) {
		if (!topics.includes(topic)) throw new InputError(`topic: "${topic}" is not a topic on this site.`);
		out.topic = topic;
	}
	if (r.channel !== undefined && r.channel !== null && r.channel !== "") {
		if (!isChannel(r.channel)) throw new InputError(`channel: "${String(r.channel)}" is not a channel.`);
		out.channel = r.channel;
	}
	if (!out.token && !out.email) throw new InputError("Either token or email is required.");
	return out;
}

export function parseRequestLink(input: unknown): { email: string } {
	return { email: requireEmail(record(input).email) };
}

export interface AccountUpdateInput {
	token: string;
	topics: Topic[];
	channels: Channel[];
}

export function parseAccountUpdate(input: unknown, topics: readonly string[]): AccountUpdateInput {
	const r = record(input);
	return {
		token: requireText(r.token, "token", 128),
		topics: parseTopicList(r.topics, topics, "topics", true),
		channels: parseChannelList(r.channels, "channels", true),
	};
}

export interface PushSubscribeInput {
	token: string;
	endpoint: string;
	p256dh: string;
	auth: string;
}

export function parsePushSubscribe(input: unknown): PushSubscribeInput {
	const r = record(input);
	const endpoint = requireText(r.endpoint, "endpoint", 2048);
	if (!/^https:\/\//.test(endpoint)) throw new InputError("endpoint must be an https URL.");
	return {
		token: requireText(r.token, "token", 128),
		endpoint,
		p256dh: requireText(r.p256dh, "p256dh", 256),
		auth: requireText(r.auth, "auth", 256),
	};
}

export function parseCronTrigger(input: unknown): { secret: string } {
	return { secret: requireText(record(input).secret, "secret", 256) };
}

/** Accepts `cronSecret`, or the 0.1.x field name `matchdayCronSecret`. */
export function parseAdminSettings(input: unknown): { cronSecret: string } {
	const r = record(input);
	const value = r.cronSecret ?? r.matchdayCronSecret;
	return { cronSecret: requireText(value, "cronSecret", 256, 16) };
}
