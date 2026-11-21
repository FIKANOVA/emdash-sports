// src/plugin.ts — the SandboxedPlugin wiring: hooks and routes, in the
// same authoring shape as packages/emdash-sports/src/plugin.ts (type-only
// import from emdash/plugin, `satisfies SandboxedPlugin`, hooks/routes
// return plain data or throw a plain `Error` — this plugin never imports
// `PluginRouteError`, that helper belongs to the OTHER (native-format)
// dashcommerce plugin, not this sandboxed one).
import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import { z } from "astro/zod";
import { logConsent } from "./consent";
import {
	emailSubscribersForTopic,
	findFanByEmail,
	findOrCreateFan,
	getFan,
	listFanSubscriptions,
	markFanVerified,
	normalizeEmail,
	removeAllEmailSubscriptions,
	removeSubscription,
	upsertSubscription,
} from "./fans";
import { upsertPushSubscription } from "./push";
import { runReminderSweep } from "./reminders";
import { isUniqueViolation } from "./storage";
import { CHANNELS, TOPICS, isChannel, isTopic } from "./topics";
import type { Channel, Topic, VerificationToken } from "./topics";
import { expiryFromNow, generateToken, isExpired } from "./tokens";

// -- Shared token helpers --------------------------------------------------

function tokensStore(ctx: PluginContext) {
	return (ctx.storage as unknown as {
		verification_tokens: {
			get(id: string): Promise<VerificationToken | null>;
			put(id: string, data: VerificationToken): Promise<void>;
			delete(id: string): Promise<boolean>;
		};
	}).verification_tokens;
}

async function mintToken(
	ctx: PluginContext,
	fanId: string,
	purpose: VerificationToken["purpose"],
	hoursValid: number,
): Promise<string> {
	const id = generateToken(32);
	const row: VerificationToken = {
		id,
		fanId,
		purpose,
		expiresAt: expiryFromNow(hoursValid),
	};
	await tokensStore(ctx).put(id, row);
	return id;
}

/** Looks up + validates a token for an expected purpose. Throws a
 * plain Error (not PluginRouteError) for any invalid state, per this
 * plugin's error-handling convention. Deletes expired tokens found
 * along the way so they don't linger. */
async function requireToken(
	ctx: PluginContext,
	token: string,
	purpose: VerificationToken["purpose"],
): Promise<VerificationToken> {
	const row = await tokensStore(ctx).get(token);
	if (!row) throw new Error("Token not found or already used");
	if (row.purpose !== purpose) throw new Error("Token is not valid for this action");
	if (isExpired(row.expiresAt)) {
		await tokensStore(ctx).delete(token);
		throw new Error("Token has expired");
	}
	return row;
}

async function maybeSendVerificationEmail(ctx: PluginContext, email: string, token: string): Promise<void> {
	if (!ctx.email) {
		ctx.log.warn("emdash-matchday: email:send capability unavailable, skipping verification email");
		return;
	}
	try {
		await ctx.email.send({
			to: email,
			subject: "Confirm your subscription",
			// The site builds the actual verification URL (this plugin
			// doesn't know its own public origin) -- same reasoning as
			// orders-public.ts's draft-id pattern: return the raw token,
			// let the caller construct the link. Here we can only give
			// fans the raw token in the email body as a fallback; the
			// `subscribe` route response also returns it so the site can
			// build a proper link and re-send/display it if it wants.
			text: `Use this code to confirm your subscription: ${token}`,
		});
	} catch (err) {
		ctx.log.warn("emdash-matchday: failed to send verification email", { email, err: String(err) });
	}
}

async function maybeSendAccessLinkEmail(ctx: PluginContext, email: string, token: string): Promise<void> {
	if (!ctx.email) {
		ctx.log.warn("emdash-matchday: email:send capability unavailable, skipping account-access email");
		return;
	}
	try {
		await ctx.email.send({
			to: email,
			subject: "Your preference-centre access link",
			text: `Use this code to access your preferences: ${token}`,
		});
	} catch (err) {
		ctx.log.warn("emdash-matchday: failed to send account-access email", { email, err: String(err) });
	}
}

// -- Zod schemas ------------------------------------------------------------

const topicEnum = z.enum(TOPICS);
const channelEnum = z.enum(CHANNELS);

const subscribeInput = z.object({
	email: z.string().email(),
	topics: z.array(topicEnum).min(1),
	channels: z.array(channelEnum).min(1),
});

const verifyInput = z.object({ token: z.string().min(1) });

const unsubscribeInput = z.object({
	token: z.string().min(1).optional(),
	email: z.string().email().optional(),
	topic: topicEnum.optional(),
	channel: channelEnum.optional(),
});

const accountInput = z.object({ token: z.string().min(1) });

const requestLinkInput = z.object({ email: z.string().email() });

const accountUpdateInput = z.object({
	token: z.string().min(1),
	topics: z.array(topicEnum),
	channels: z.array(channelEnum),
});

const pushSubscribeInput = z.object({
	token: z.string().min(1),
	endpoint: z.string().min(1),
	p256dh: z.string().min(1),
	auth: z.string().min(1),
});

const cronTriggerInput = z.object({ secret: z.string().min(1) });

// -- Route logic --------------------------------------------------------
// Exported (not just used by the routes map below) so tests can call
// these directly against a fake PluginContext without going through
// the SandboxedPlugin RPC boundary.

export async function handleSubscribe(input: z.infer<typeof subscribeInput>, ctx: PluginContext) {
	const { email, topics, channels } = input;
	const fan = await findOrCreateFan(ctx, email);

	for (const topic of topics as Topic[]) {
		for (const channel of channels as Channel[]) {
			const { created } = await upsertSubscription(ctx, fan.id, topic, channel);
			if (created) {
				await logConsent(ctx, { fanId: fan.id, action: "subscribe", topic, channel });
			}
		}
	}

	if (!fan.data.verifiedAt) {
		const token = await mintToken(ctx, fan.id, "double-opt-in", 24);
		await maybeSendVerificationEmail(ctx, fan.data.email, token);
		return { fanId: fan.id, verified: false, verificationToken: token };
	}

	return { fanId: fan.id, verified: true };
}

export async function handleVerify(input: z.infer<typeof verifyInput>, ctx: PluginContext) {
	const row = await requireToken(ctx, input.token, "double-opt-in");
	await markFanVerified(ctx, row.fanId);
	await logConsent(ctx, { fanId: row.fanId, action: "verify" });
	await tokensStore(ctx).delete(input.token);

	const fan = await getFan(ctx, row.fanId);
	return { verified: true, email: fan?.email ?? null };
}

export async function handleUnsubscribe(input: z.infer<typeof unsubscribeInput>, ctx: PluginContext) {
	// Mode (a): token-based -- removes exactly the subscription the
	// unsubscribe token was minted for.
	if (input.token) {
		const row = await requireToken(ctx, input.token, "unsubscribe");
		await tokensStore(ctx).delete(input.token);
		if (row.topic && row.channel) {
			await removeSubscription(ctx, row.fanId, row.topic, row.channel);
			await logConsent(ctx, { fanId: row.fanId, action: "unsubscribe", topic: row.topic, channel: row.channel });
			return { unsubscribed: true };
		}
		// Token minted without a specific topic/channel -- treat as a
		// global unsubscribe (same semantics as mode (b) with no topic).
		await removeAllEmailSubscriptions(ctx, row.fanId);
		await logConsent(ctx, { fanId: row.fanId, action: "global-unsubscribe" });
		return { unsubscribed: true };
	}

	// Mode (b): direct email (+ optional topic/channel).
	if (!input.email) throw new Error("Either token or email is required");
	const fan = await findFanByEmail(ctx, input.email);
	if (!fan) return { unsubscribed: true }; // don't leak whether the address exists

	if (input.topic) {
		const channel = input.channel ?? "email";
		await removeSubscription(ctx, fan.id, input.topic, channel);
		await logConsent(ctx, { fanId: fan.id, action: "unsubscribe", topic: input.topic, channel });
		return { unsubscribed: true };
	}

	// No topic -- global unsubscribe: remove ALL email-channel subscriptions.
	await removeAllEmailSubscriptions(ctx, fan.id);
	await logConsent(ctx, { fanId: fan.id, action: "global-unsubscribe" });
	return { unsubscribed: true };
}

export async function handleAccount(input: z.infer<typeof accountInput>, ctx: PluginContext) {
	const row = await requireToken(ctx, input.token, "account-access");
	const fan = await getFan(ctx, row.fanId);
	if (!fan) throw new Error("Fan not found");

	const subs = await listFanSubscriptions(ctx, row.fanId);
	const subscriptions = subs.map((s) => ({ topic: s.data.topic, channel: s.data.channel }));

	const pushStore = (ctx.storage as unknown as {
		push_subscriptions: { query(opts: { where: Record<string, unknown>; limit?: number }): Promise<{ items: unknown[] }> };
	}).push_subscriptions;
	const pushRows = await pushStore.query({ where: { fanId: row.fanId }, limit: 10 });

	return {
		email: fan.email,
		verified: Boolean(fan.verifiedAt),
		subscriptions,
		hasPushSubscription: pushRows.items.length > 0,
	};
}

export async function handleRequestLink(input: z.infer<typeof requestLinkInput>, ctx: PluginContext) {
	const fan = await findFanByEmail(ctx, input.email);
	if (fan) {
		const token = await mintToken(ctx, fan.id, "account-access", 2);
		await maybeSendAccessLinkEmail(ctx, fan.data.email, token);
	}
	// Always the same response regardless of whether the fan exists --
	// don't leak whether an address is subscribed.
	return { sent: true };
}

export async function handleAccountUpdate(input: z.infer<typeof accountUpdateInput>, ctx: PluginContext) {
	const row = await requireToken(ctx, input.token, "account-access");
	const wanted = new Set<string>();
	for (const topic of input.topics as Topic[]) {
		for (const channel of input.channels as Channel[]) {
			wanted.add(`${topic}:${channel}`);
		}
	}

	const current = await listFanSubscriptions(ctx, row.fanId);
	const currentKeys = new Set(current.map((s) => `${s.data.topic}:${s.data.channel}`));

	// Add missing.
	for (const key of wanted) {
		if (currentKeys.has(key)) continue;
		const [topic, channel] = key.split(":") as [Topic, Channel];
		const { created } = await upsertSubscription(ctx, row.fanId, topic, channel);
		if (created) await logConsent(ctx, { fanId: row.fanId, action: "subscribe", topic, channel });
	}

	// Remove no-longer-wanted.
	for (const sub of current) {
		const key = `${sub.data.topic}:${sub.data.channel}`;
		if (wanted.has(key)) continue;
		await removeSubscription(ctx, row.fanId, sub.data.topic, sub.data.channel);
		await logConsent(ctx, { fanId: row.fanId, action: "unsubscribe", topic: sub.data.topic, channel: sub.data.channel });
	}

	return { updated: true };
}

export async function handlePushSubscribe(input: z.infer<typeof pushSubscribeInput>, ctx: PluginContext) {
	const row = await requireToken(ctx, input.token, "account-access");
	const result = await upsertPushSubscription(ctx, {
		fanId: row.fanId,
		endpoint: input.endpoint,
		p256dh: input.p256dh,
		auth: input.auth,
	});
	return { subscribed: true, created: result.created };
}

export async function handleCronTrigger(input: z.infer<typeof cronTriggerInput>, ctx: PluginContext) {
	const expected = await ctx.kv.get<string>("settings:matchdayCronSecret");
	if (!expected || input.secret !== expected) {
		throw new Error("Invalid or unconfigured cron secret");
	}
	const remindersSent = await runReminderSweep(ctx);
	return { remindersSent, ranAt: new Date().toISOString() };
}

const adminSettingsInput = z.object({
	matchdayCronSecret: z.string().min(16, "Must be at least 16 characters — use `openssl rand -hex 32`."),
});

/** Writes the shared secret `cron-trigger` compares incoming calls
 * against. Deliberately NOT `public: true` (see the routes map below) —
 * this requires a normal authenticated EmDash admin session, unlike
 * `cron-trigger` itself which is secret-gated instead of session-gated
 * because it's called by the host site's own worker.ts, not a browser. */
export async function handleAdminSettings(input: z.infer<typeof adminSettingsInput>, ctx: PluginContext) {
	await ctx.kv.set("settings:matchdayCronSecret", input.matchdayCronSecret);
	return { saved: true };
}

// -- SandboxedPlugin default export -----------------------------------

export default {
	hooks: {
		// This won't fire on deployed Workers per the known limitation
		// (README.md's "Cron on Cloudflare Workers" section) but WILL
		// fire in local `astro dev` -- implemented fully, not stubbed,
		// and shares runReminderSweep with the cron-trigger route so
		// there is exactly one sweep implementation.
		cron: async (_event, ctx) => {
			await runReminderSweep(ctx);
		},

		// Marketing fan-out must never block the actual content publish
		// -- errorPolicy: "continue" (docs.emdashcms.com/plugins/creating-plugins/hooks/),
		// same config-object shape as emdash-sports's content:afterSave.
		"content:afterPublish": {
			errorPolicy: "continue",
			handler: async (event, ctx) => {
				if (event.collection !== "posts") return;
				const content = event.content as Record<string, unknown> | undefined;
				const title = (content as any)?.title ?? (content as any)?.data?.title ?? "New post";
				const excerpt =
					(content as any)?.excerpt ?? (content as any)?.data?.excerpt ?? "Check out our latest post.";

				const subscribers = await emailSubscribersForTopic(ctx, "news");
				for (const subscriber of subscribers) {
					try {
						if (!ctx.email) {
							ctx.log.warn("emdash-matchday: email:send capability unavailable, skipping news fan-out");
							break;
						}
						await ctx.email.send({
							to: subscriber.email,
							subject: `New post: ${title}`,
							text: String(excerpt),
						});
					} catch (err) {
						ctx.log.warn("emdash-matchday: failed to send news fan-out email", {
							to: subscriber.email,
							err: String(err),
						});
					}
				}
			},
		},
	},

	routes: {
		subscribe: {
			public: true,
			input: subscribeInput,
			handler: async (routeCtx, ctx) => handleSubscribe(routeCtx.input as z.infer<typeof subscribeInput>, ctx),
		},

		verify: {
			public: true,
			input: verifyInput,
			handler: async (routeCtx, ctx) => handleVerify(routeCtx.input as z.infer<typeof verifyInput>, ctx),
		},

		unsubscribe: {
			public: true,
			input: unsubscribeInput,
			handler: async (routeCtx, ctx) => handleUnsubscribe(routeCtx.input as z.infer<typeof unsubscribeInput>, ctx),
		},

		// GET -- input schema is REQUIRED for GET query params to reach
		// routeCtx.input at all, per emdash-sports/src/plugin.ts's `standings`
		// route comment (confirmed the hard way in this codebase).
		account: {
			public: true,
			input: accountInput,
			handler: async (routeCtx, ctx) => handleAccount(routeCtx.input as z.infer<typeof accountInput>, ctx),
		},

		"account/request-link": {
			public: true,
			input: requestLinkInput,
			handler: async (routeCtx, ctx) => handleRequestLink(routeCtx.input as z.infer<typeof requestLinkInput>, ctx),
		},

		"account/update": {
			public: true,
			input: accountUpdateInput,
			handler: async (routeCtx, ctx) => handleAccountUpdate(routeCtx.input as z.infer<typeof accountUpdateInput>, ctx),
		},

		"push/subscribe": {
			public: true,
			input: pushSubscribeInput,
			handler: async (routeCtx, ctx) => handlePushSubscribe(routeCtx.input as z.infer<typeof pushSubscribeInput>, ctx),
		},

		// Secret-gated (settings:matchdayCronSecret) rather than
		// `public: false` -- this route IS meant to be called
		// unauthenticated, by the host site's own worker.ts scheduled()
		// handler, per README.md's "Cron on Cloudflare Workers" workaround.
		"cron-trigger": {
			public: true,
			input: cronTriggerInput,
			handler: async (routeCtx, ctx) => handleCronTrigger(routeCtx.input as z.infer<typeof cronTriggerInput>, ctx),
		},

		// No `public: true` -- requires a real admin session, unlike
		// cron-trigger above. Sets the shared secret cron-trigger checks.
		"admin/settings": {
			input: adminSettingsInput,
			handler: async (routeCtx, ctx) => handleAdminSettings(routeCtx.input as z.infer<typeof adminSettingsInput>, ctx),
		},
	},
} satisfies SandboxedPlugin;

// Re-exported for tests (isUniqueViolation, isTopic, isChannel, normalizeEmail
// are exercised directly rather than only through route handlers).
export { isUniqueViolation, isTopic, isChannel, normalizeEmail };
