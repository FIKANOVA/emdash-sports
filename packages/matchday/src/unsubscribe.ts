// unsubscribe.ts: one-click unsubscribe codes for every email the plugin sends.
//
// A code is `u1.<fanId>.<topic or ->.<channel>.<signature>`, signed with an
// HMAC secret the plugin keeps in its own KV. Codes are not stored, so a
// sweep can put one in every email without writing a row per send, and a
// code keeps working for as long as the fan keeps the email. A code only
// ever removes subscriptions, so a leaked one cannot add anything.

import type { PluginContext } from "emdash/plugin";
import { UNSUBSCRIBE_SECRET_KV } from "./settings";
import { generateToken, hmacSha256Hex } from "./tokens";
import { isChannel, type Channel, type Topic } from "./topics";

const VERSION = "u1";
/** 128 bits of the HMAC-SHA256 output, as hex. Plenty against forgery, and keeps codes short. */
const SIG_HEX = 32;
const ALL_TOPICS = "-";

export interface UnsubscribeScope {
	fanId: string;
	/** `null` removes every email subscription the fan has. */
	topic: Topic | null;
	channel: Channel;
}

/** The plugin's signing secret, created the first time it is needed. */
export async function unsubscribeSecret(ctx: PluginContext): Promise<string> {
	const existing = await ctx.kv.get<string>(UNSUBSCRIBE_SECRET_KV);
	if (typeof existing === "string" && existing.length >= 32) return existing;
	await ctx.kv.set(UNSUBSCRIBE_SECRET_KV, generateToken(48));
	// Read back, so two sweeps that race here sign with the same value.
	const stored = await ctx.kv.get<string>(UNSUBSCRIBE_SECRET_KV);
	if (typeof stored !== "string") throw new Error("Could not store the unsubscribe secret");
	return stored;
}

export async function signUnsubscribe(scope: UnsubscribeScope, secret: string): Promise<string> {
	const payload = `${VERSION}.${scope.fanId}.${scope.topic ?? ALL_TOPICS}.${scope.channel}`;
	const sig = (await hmacSha256Hex(secret, payload)).slice(0, SIG_HEX);
	return `${payload}.${sig}`;
}

/** Returns what a code unsubscribes, or null if it is malformed or forged. */
export async function readUnsubscribe(code: string, secret: string): Promise<UnsubscribeScope | null> {
	const parts = code.split(".");
	if (parts.length < 5 || parts[0] !== VERSION) return null;
	const sig = parts[parts.length - 1]!;
	const channel = parts[parts.length - 2]!;
	const topic = parts[parts.length - 3]!;
	const fanId = parts.slice(1, parts.length - 3).join(".");
	if (!fanId || !topic || !isChannel(channel) || !/^[0-9a-f]+$/.test(sig) || sig.length !== SIG_HEX) return null;

	const payload = parts.slice(0, -1).join(".");
	const expected = (await hmacSha256Hex(secret, payload)).slice(0, SIG_HEX);
	let diff = 0;
	for (let i = 0; i < SIG_HEX; i += 1) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
	if (diff !== 0) return null;
	return { fanId, topic: topic === ALL_TOPICS ? null : topic, channel };
}
