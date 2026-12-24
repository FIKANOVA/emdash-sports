/**
 * Fan identity + subscription helpers shared by the routes in
 * `plugin.ts` and the reminder sweep in `reminders.ts`.
 */

import type { PluginContext } from "emdash/plugin";
import { isUniqueViolation, type StorageCollection } from "./storage";
import { generateToken } from "./tokens";
import type { Channel, Fan, Subscription, Topic } from "./topics";
import { subKey } from "./topics";

function fansStore(ctx: PluginContext): StorageCollection<Fan> {
	return (ctx.storage as unknown as { fans: StorageCollection<Fan> }).fans;
}

function subscriptionsStore(ctx: PluginContext): StorageCollection<Subscription> {
	return (ctx.storage as unknown as { subscriptions: StorageCollection<Subscription> }).subscriptions;
}

export function normalizeEmail(email: string): string {
	return email.trim().toLowerCase();
}

/** Finds a fan by email (case/whitespace-normalised). Storage has no
 * secondary-index-scoped `get`, so this scans via `query({ where })` —
 * the `email` uniqueIndex still guarantees at most one match. */
export async function findFanByEmail(ctx: PluginContext, email: string): Promise<{ id: string; data: Fan } | null> {
	const normalized = normalizeEmail(email);
	const result = await fansStore(ctx).query({ where: { email: normalized }, limit: 1 });
	const first = result.items[0];
	return first ? { id: first.id, data: first.data } : null;
}

/** Find-or-create a fan by email. Idempotent under a racing duplicate
 * create: if the `put` throws a unique violation on `email`, re-reads
 * and returns the row the other writer just created. */
export async function findOrCreateFan(ctx: PluginContext, email: string): Promise<{ id: string; data: Fan; created: boolean }> {
	const normalized = normalizeEmail(email);
	const existing = await findFanByEmail(ctx, normalized);
	if (existing) return { ...existing, created: false };

	const id = generateToken(20);
	const row: Fan = {
		id,
		email: normalized,
		verifiedAt: null,
		createdAt: new Date().toISOString(),
	};
	try {
		await fansStore(ctx).put(id, row);
		return { id, data: row, created: true };
	} catch (err) {
		if (!isUniqueViolation(err)) throw err;
		const raced = await findFanByEmail(ctx, normalized);
		if (raced) return { ...raced, created: false };
		throw err;
	}
}

export async function getFan(ctx: PluginContext, fanId: string): Promise<Fan | null> {
	return fansStore(ctx).get(fanId);
}

export async function markFanVerified(ctx: PluginContext, fanId: string, fan: Fan): Promise<void> {
	await fansStore(ctx).put(fanId, { ...fan, verifiedAt: new Date().toISOString() });
}

/**
 * Adds the subscriptions a fan does not have yet and returns those. Bulk
 * reads and writes, to stay within one run's calls (budget.ts). Safe to
 * repeat: `subKey` is unique, so a racing twin makes this read again.
 */
export async function addSubscriptions(
	ctx: PluginContext,
	fanId: string,
	wanted: ReadonlyArray<{ topic: Topic; channel: Channel }>,
): Promise<Array<{ topic: Topic; channel: Channel }>> {
	for (let attempt = 1; ; attempt += 1) {
		const have = new Set((await listFanSubscriptions(ctx, fanId)).map((sub) => sub.data.subKey));
		const missing = wanted.filter(({ topic, channel }) => !have.has(subKey(fanId, topic, channel)));
		if (missing.length === 0) return [];
		const consentAt = new Date().toISOString();
		const rows = missing.map(({ topic, channel }): Subscription => ({
			id: generateToken(20),
			fanId,
			topic,
			channel,
			consentAt,
			subKey: subKey(fanId, topic, channel),
		}));
		try {
			await subscriptionsStore(ctx).putMany(rows.map((row) => ({ id: row.id, data: row })));
			return missing;
		} catch (err) {
			if (!isUniqueViolation(err) || attempt > 1) throw err;
		}
	}
}

export async function removeSubscriptions(ctx: PluginContext, ids: string[]): Promise<void> {
	if (ids.length > 0) await subscriptionsStore(ctx).deleteMany(ids);
}

export async function removeSubscription(
	ctx: PluginContext,
	fanId: string,
	topic: Topic,
	channel: Channel,
): Promise<boolean> {
	const store = subscriptionsStore(ctx);
	const key = subKey(fanId, topic, channel);
	const existing = await store.query({ where: { subKey: key }, limit: 1 });
	const row = existing.items[0];
	if (!row) return false;
	await store.delete(row.id);
	return true;
}

export async function listFanSubscriptions(ctx: PluginContext, fanId: string): Promise<Array<{ id: string; data: Subscription }>> {
	const store = subscriptionsStore(ctx);
	// EmDash's largest page. A fan has at most one row per topic and channel.
	const result = await store.query({ where: { fanId }, limit: 100 });
	return result.items;
}

export async function removeAllEmailSubscriptions(ctx: PluginContext, fanId: string): Promise<Array<{ id: string; data: Subscription }>> {
	const store = subscriptionsStore(ctx);
	const result = await store.query({ where: { fanId, channel: "email" }, limit: 100 });
	if (result.items.length > 0) await store.deleteMany(result.items.map((row) => row.id));
	return result.items;
}

/** Small enough that one query can look up what the whole page was sent. */
const PAGE_SIZE = 45;

export interface Subscriber {
	fanId: string;
	email: string;
}

export interface SubscriberPage {
	fans: Subscriber[];
	/** Where the next page starts; missing on the last one. */
	cursor?: string;
}

/** getMany returns a Map, which some sandbox bridges turn into a plain object or a list of pairs. */
function manyToMap<T>(found: unknown): Map<string, T> {
	if (found instanceof Map) return found as Map<string, T>;
	if (Array.isArray(found)) return new Map(found as Array<[string, T]>);
	return new Map(Object.entries((found ?? {}) as Record<string, T>));
}

/**
 * One page of confirmed email-channel subscribers of a topic, resolved to
 * their addresses. Used by the reminder sweep and the news fan-out.
 *
 * Only fans who completed double opt-in (`verifiedAt` set) are returned.
 * An address that has not confirmed never receives a reminder or a news
 * email, whatever subscription rows exist for it (SPEC MS-15).
 */
export async function emailSubscribersForTopic(ctx: PluginContext, topic: Topic, cursor?: string): Promise<SubscriberPage> {
	const page = await subscriptionsStore(ctx).query({ where: { topic, channel: "email" }, limit: PAGE_SIZE, cursor });
	const ids = [...new Set(page.items.map((sub) => sub.data.fanId))];
	const found = ids.length > 0 ? manyToMap<Fan>(await fansStore(ctx).getMany(ids)) : new Map<string, Fan>();
	const fans = ids.flatMap((fanId) => {
		const fan = found.get(fanId);
		return fan?.verifiedAt ? [{ fanId, email: fan.email }] : [];
	});
	return { fans, cursor: page.hasMore ? page.cursor : undefined };
}
