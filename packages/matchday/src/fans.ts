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

export async function markFanVerified(ctx: PluginContext, fanId: string): Promise<void> {
	const fan = await fansStore(ctx).get(fanId);
	if (!fan) return;
	await fansStore(ctx).put(fanId, { ...fan, verifiedAt: new Date().toISOString() });
}

/** Upserts a subscription for (fanId, topic, channel). Returns
 * `{ created: false }` if it already existed (idempotent no-op) —
 * detected via the `subKey` unique index. */
export async function upsertSubscription(
	ctx: PluginContext,
	fanId: string,
	topic: Topic,
	channel: Channel,
): Promise<{ id: string; created: boolean }> {
	const key = subKey(fanId, topic, channel);
	const store = subscriptionsStore(ctx);

	const existing = await store.query({ where: { subKey: key }, limit: 1 });
	if (existing.items[0]) return { id: existing.items[0].id, created: false };

	const id = generateToken(20);
	const row: Subscription = {
		id,
		fanId,
		topic,
		channel,
		consentAt: new Date().toISOString(),
		subKey: key,
	};
	try {
		await store.put(id, row);
		return { id, created: true };
	} catch (err) {
		if (!isUniqueViolation(err)) throw err;
		// Raced with a concurrent identical subscribe — treat as already-existing.
		const raced = await store.query({ where: { subKey: key }, limit: 1 });
		if (raced.items[0]) return { id: raced.items[0].id, created: false };
		throw err;
	}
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
	const result = await store.query({ where: { fanId }, limit: 1000 });
	return result.items;
}

export async function removeAllEmailSubscriptions(ctx: PluginContext, fanId: string): Promise<Array<{ id: string; data: Subscription }>> {
	const store = subscriptionsStore(ctx);
	const result = await store.query({ where: { fanId, channel: "email" }, limit: 1000 });
	for (const row of result.items) {
		await store.delete(row.id);
	}
	return result.items;
}

/** Storage pages are read in this size; the cap stops a runaway sweep. */
const PAGE_SIZE = 500;
const MAX_SUBSCRIBERS = 20_000;

/**
 * Confirmed email-channel subscribers of a topic, resolved to their
 * addresses. Used by the reminder sweep and the news fan-out.
 *
 * Only fans who completed double opt-in (`verifiedAt` set) are returned.
 * An address that has not confirmed never receives a reminder or a news
 * email, whatever subscription rows exist for it (SPEC MS-15).
 */
export async function emailSubscribersForTopic(
	ctx: PluginContext,
	topic: Topic,
): Promise<Array<{ fanId: string; email: string }>> {
	const store = subscriptionsStore(ctx);
	const out: Array<{ fanId: string; email: string }> = [];
	const seen = new Set<string>();
	let cursor: string | undefined;
	let read = 0;
	do {
		const page = await store.query({ where: { topic, channel: "email" }, limit: PAGE_SIZE, cursor });
		const fanIds = page.items.map((sub) => sub.data.fanId).filter((id) => !seen.has(id));
		// Single gets rather than getMany: a Map does not survive every
		// sandbox bridge serialisation, and a page is at most PAGE_SIZE rows.
		const fans = await Promise.all(fanIds.map((id) => fansStore(ctx).get(id)));
		fanIds.forEach((fanId, i) => {
			seen.add(fanId);
			const fan = fans[i];
			if (fan && fan.verifiedAt) out.push({ fanId, email: fan.email });
		});
		read += page.items.length;
		cursor = page.hasMore ? page.cursor : undefined;
	} while (cursor && read < MAX_SUBSCRIBERS);
	if (cursor) ctx.log.warn("matchday: subscriber list truncated", { topic, read });
	return out;
}
