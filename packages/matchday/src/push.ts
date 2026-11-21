/**
 * Web push — storage only, no send-side implementation (yet).
 *
 * This module intentionally has no `sendPush()` function. Sending a
 * real web-push notification requires:
 *
 *   1. A VAPID JWT, ES256-signed via `crypto.subtle` (the applicationServerKey
 *      handshake), added as the `Authorization`/`Crypto-Key` headers.
 *   2. The notification payload encrypted per RFC 8291 (aes128gcm, using
 *      the subscription's `p256dh`/`auth` keys) before it's POSTed to the
 *      subscription's `endpoint`.
 *
 * Both are a genuinely separate, sizeable crypto task — out of scope
 * for this pass per README.md's "What this plugin cannot do".
 *
 * TODO(push-send): implement VAPID JWT signing (ES256 via crypto.subtle)
 * + aes128gcm payload encryption per RFC 8291, then wire a `sendPush()`
 * call into `runReminderSweep` (reminders.ts) and the
 * `content:afterPublish` news fan-out (plugin.ts) for `web_push`-channel
 * subscribers. Until that lands, both of those call sites only ever
 * send the `"email"` channel — `web_push` subscriptions are stored
 * (via the `push/subscribe` route below) but never actually notified.
 */

import type { PluginContext } from "emdash/plugin";
import type { StorageCollection } from "./storage";
import type { PushSubscription } from "./topics";

function pushStore(ctx: PluginContext): StorageCollection<PushSubscription> {
	return (ctx.storage as unknown as { push_subscriptions: StorageCollection<PushSubscription> })
		.push_subscriptions;
}

/** Upserts a push subscription row keyed by `endpoint` (the natural
 * key — re-registering the same browser subscription is idempotent). */
export async function upsertPushSubscription(
	ctx: PluginContext,
	input: { fanId: string; endpoint: string; p256dh: string; auth: string },
): Promise<{ id: string; created: boolean }> {
	const store = pushStore(ctx);
	const existing = await store.query({ where: { endpoint: input.endpoint }, limit: 1 });
	const found = existing.items[0];
	if (found) {
		await store.put(found.id, {
			...found.data,
			p256dh: input.p256dh,
			auth: input.auth,
			fanId: input.fanId,
		});
		return { id: found.id, created: false };
	}

	const id = crypto.randomUUID();
	const row: PushSubscription = {
		id,
		fanId: input.fanId,
		endpoint: input.endpoint,
		p256dh: input.p256dh,
		auth: input.auth,
		createdAt: new Date().toISOString(),
	};
	await store.put(id, row);
	return { id, created: true };
}
