// plugin.ts: the SandboxedPlugin wiring for MatchSheet Matchday: hooks and
// routes. Route handlers are exported so unit tests can call them with a
// fake context; the routes map below only adapts them.
//
// Capabilities: content:read (fixtures, events, teams, the news hook) and
// email:send. Nothing here calls ctx.http, so there are no allowed hosts.
import type { PluginContext, SandboxedPlugin } from "emdash/plugin";
import { logConsent } from "./consent";
import { newsSummary } from "./content";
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
import {
	parseAccountUpdate,
	parseAdminSettings,
	parseCronTrigger,
	parsePushSubscribe,
	parseRequestLink,
	parseSubscribe,
	parseToken,
	parseUnsubscribe,
} from "./input";
import { upsertPushSubscription } from "./push";
import { claimReminderSend, emailFooter, runReminderSweep } from "./reminders";
import { CRON_SECRET_SETTING, linkFor, readCronSecret, readSettings } from "./settings";
import { isUniqueViolation } from "./storage";
import type { VerificationToken } from "./topics";
import { expiryFromNow, generateToken, isExpired } from "./tokens";
import { readUnsubscribe, signUnsubscribe, unsubscribeSecret } from "./unsubscribe";

/** Name of the recurring cron task that runs the reminder sweep. */
export const SWEEP_TASK = "reminder-sweep";
/** Every 15 minutes. Reminder windows are hours wide, so this is plenty. */
export const SWEEP_SCHEDULE = "*/15 * * * *";

// -- Tokens ----------------------------------------------------------------

function tokensStore(ctx: PluginContext) {
	return (
		ctx.storage as unknown as {
			verification_tokens: {
				get(id: string): Promise<VerificationToken | null>;
				put(id: string, data: VerificationToken): Promise<void>;
				delete(id: string): Promise<boolean>;
			};
		}
	).verification_tokens;
}

async function mintToken(
	ctx: PluginContext,
	fanId: string,
	purpose: VerificationToken["purpose"],
	hoursValid: number,
	extra: Pick<VerificationToken, "topics" | "channels"> = {},
): Promise<string> {
	const id = generateToken(32);
	await tokensStore(ctx).put(id, { id, fanId, purpose, expiresAt: expiryFromNow(hoursValid), ...extra });
	return id;
}

/** Looks up a token for an expected purpose, deleting it if it has expired. */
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

async function sendOrWarn(ctx: PluginContext, to: string, subject: string, text: string, what: string): Promise<void> {
	if (!ctx.email) {
		ctx.log.warn(`matchday: no email provider is configured, skipping the ${what} email`);
		return;
	}
	try {
		await ctx.email.send({ to, subject, text });
	} catch (err) {
		// The address is left out of the log on purpose.
		ctx.log.warn(`matchday: failed to send the ${what} email`, { err: String(err) });
	}
}

function siteName(ctx: PluginContext): string {
	const name = (ctx.site as { name?: unknown } | undefined)?.name;
	return typeof name === "string" && name.trim() !== "" ? name.trim() : "the club";
}

// -- Route logic -----------------------------------------------------------

/** Topic ids as a readable list for email copy: "news, events and squads". */
function topicList(topics: readonly string[]): string {
	if (topics.length <= 1) return topics.join("");
	return `${topics.slice(0, -1).join(", ")} and ${topics[topics.length - 1]}`;
}

/** The part of an email that hands over a code: a link when the site set a template, else the code. */
function codeLines(template: string | null, token: string, action: string): string {
	const link = linkFor(template, token);
	return link ? `Open this link to ${action}:\n${link}` : `Enter this code on the club website to ${action}.\nCode: ${token}`;
}

/**
 * Public. Asks the owner of the address to confirm, and does nothing else:
 * subscriptions are only added by `verify`, with the token from the email.
 * The answer is the same whatever the address's state, and the token is
 * never returned, so nobody can confirm an address they cannot read.
 */
export async function handleSubscribe(input: unknown, ctx: PluginContext) {
	const config = await readSettings(ctx.settings);
	const { email, topics, channels } = parseSubscribe(input, config.topics);
	const fan = await findOrCreateFan(ctx, email);

	const token = await mintToken(ctx, fan.id, "double-opt-in", 24, { topics, channels });
	await sendOrWarn(
		ctx,
		fan.data.email,
		"Confirm your subscription",
		`Please confirm that you want ${topicList(topics)} updates from ${siteName(ctx)}.\n\n${codeLines(config.confirmUrl, token, "confirm")}\n\nThe code works for 24 hours. If you did not ask for this, ignore this email and nothing will change.`,
		"confirmation",
	);
	return { sent: true };
}

/** Public. Confirms the address and adds the subscriptions the token was minted for. */
export async function handleVerify(input: unknown, ctx: PluginContext) {
	const config = await readSettings(ctx.settings);
	const { token } = parseToken(input);
	const row = await requireToken(ctx, token, "double-opt-in");
	await tokensStore(ctx).delete(token);

	const fan = await getFan(ctx, row.fanId);
	if (!fan) throw new Error("Fan not found");
	if (!fan.verifiedAt) {
		await markFanVerified(ctx, row.fanId);
		await logConsent(ctx, { fanId: row.fanId, action: "verify" });
	}
	// Topics removed from the site since the email went out are skipped.
	const topics = (row.topics ?? []).filter((topic) => config.topics.includes(topic));
	for (const topic of topics) {
		for (const channel of row.channels ?? []) {
			const { created } = await upsertSubscription(ctx, row.fanId, topic, channel);
			if (created) await logConsent(ctx, { fanId: row.fanId, action: "subscribe", topic, channel });
		}
	}
	return { verified: true, email: fan.email };
}

/**
 * Public. With a signed `token` (from the end of any email), unsubscribes at
 * once. With an `email`, mails that address a one-click unsubscribe code
 * instead of acting, so nobody can unsubscribe someone else; the answer is
 * the same whether or not the address is known.
 */
export async function handleUnsubscribe(input: unknown, ctx: PluginContext) {
	const config = await readSettings(ctx.settings);
	const parsed = parseUnsubscribe(input, config.topics);
	const secret = await unsubscribeSecret(ctx);

	if (parsed.token) {
		const scope = await readUnsubscribe(parsed.token, secret);
		if (!scope) throw new Error("Unsubscribe code is not valid");
		if (scope.topic) {
			await removeSubscription(ctx, scope.fanId, scope.topic, scope.channel);
			await logConsent(ctx, { fanId: scope.fanId, action: "unsubscribe", topic: scope.topic, channel: scope.channel });
		} else {
			await removeAllEmailSubscriptions(ctx, scope.fanId);
			await logConsent(ctx, { fanId: scope.fanId, action: "global-unsubscribe" });
		}
		return { unsubscribed: true };
	}

	const fan = parsed.email ? await findFanByEmail(ctx, parsed.email) : null;
	if (fan) {
		const topic = parsed.topic ?? null;
		const code = await signUnsubscribe({ fanId: fan.id, topic, channel: topic ? (parsed.channel ?? "email") : "email" }, secret);
		const what = topic ? `"${topic}" updates` : "all email updates";
		await sendOrWarn(
			ctx,
			fan.data.email,
			"Unsubscribe from club updates",
			`Someone asked to stop ${what} from ${siteName(ctx)} to this address.\n\n${codeLines(config.unsubscribeUrl, code, "unsubscribe")}\n\nIf this was not you, ignore this email and nothing will change.`,
			"unsubscribe",
		);
	}
	// The same response whether or not the address is known.
	return { sent: true };
}

export async function handleAccount(input: unknown, ctx: PluginContext) {
	const { token } = parseToken(input);
	const row = await requireToken(ctx, token, "account-access");
	const fan = await getFan(ctx, row.fanId);
	if (!fan) throw new Error("Fan not found");

	const subs = await listFanSubscriptions(ctx, row.fanId);
	const pushStore = (
		ctx.storage as unknown as {
			push_subscriptions: { query(opts: { where: Record<string, unknown>; limit?: number }): Promise<{ items: unknown[] }> };
		}
	).push_subscriptions;
	const pushRows = await pushStore.query({ where: { fanId: row.fanId }, limit: 1 });
	const config = await readSettings(ctx.settings);

	return {
		email: fan.email,
		verified: Boolean(fan.verifiedAt),
		subscriptions: subs.map((s) => ({ topic: s.data.topic, channel: s.data.channel })),
		hasPushSubscription: pushRows.items.length > 0,
		availableTopics: config.topics,
	};
}

export async function handleRequestLink(input: unknown, ctx: PluginContext) {
	const config = await readSettings(ctx.settings);
	const { email } = parseRequestLink(input);
	const fan = await findFanByEmail(ctx, email);
	if (fan) {
		const token = await mintToken(ctx, fan.id, "account-access", 2);
		await sendOrWarn(
			ctx,
			fan.data.email,
			"Your preferences link",
			`You asked to change your updates from ${siteName(ctx)}.\n\n${codeLines(config.preferencesUrl, token, "choose your updates")}\n\nIt works for 2 hours. If you did not ask for this, ignore this email.`,
			"account access",
		);
	}
	// The same response whether or not the address is known.
	return { sent: true };
}

export async function handleAccountUpdate(input: unknown, ctx: PluginContext) {
	const config = await readSettings(ctx.settings);
	const parsed = parseAccountUpdate(input, config.topics);
	const row = await requireToken(ctx, parsed.token, "account-access");

	const wanted = new Map<string, { topic: string; channel: (typeof parsed.channels)[number] }>();
	for (const topic of parsed.topics) {
		for (const channel of parsed.channels) wanted.set(`${topic}\u0000${channel}`, { topic, channel });
	}
	const current = await listFanSubscriptions(ctx, row.fanId);
	const currentKeys = new Set(current.map((s) => `${s.data.topic}\u0000${s.data.channel}`));

	for (const [key, { topic, channel }] of wanted) {
		if (currentKeys.has(key)) continue;
		const { created } = await upsertSubscription(ctx, row.fanId, topic, channel);
		if (created) await logConsent(ctx, { fanId: row.fanId, action: "subscribe", topic, channel });
	}
	for (const sub of current) {
		if (wanted.has(`${sub.data.topic}\u0000${sub.data.channel}`)) continue;
		await removeSubscription(ctx, row.fanId, sub.data.topic, sub.data.channel);
		await logConsent(ctx, { fanId: row.fanId, action: "unsubscribe", topic: sub.data.topic, channel: sub.data.channel });
	}
	return { updated: true };
}

export async function handlePushSubscribe(input: unknown, ctx: PluginContext) {
	const parsed = parsePushSubscribe(input);
	const row = await requireToken(ctx, parsed.token, "account-access");
	const result = await upsertPushSubscription(ctx, {
		fanId: row.fanId,
		endpoint: parsed.endpoint,
		p256dh: parsed.p256dh,
		auth: parsed.auth,
	});
	return { subscribed: true, created: result.created };
}

/** Constant-time string comparison, so the secret cannot be guessed byte by byte. */
function sameSecret(a: string, b: string): boolean {
	const enc = new TextEncoder();
	const x = enc.encode(a);
	const y = enc.encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	return diff === 0;
}

export async function handleCronTrigger(input: unknown, ctx: PluginContext) {
	const { secret } = parseCronTrigger(input);
	const expected = await readCronSecret(ctx.settings, ctx.kv);
	if (!expected || !sameSecret(secret, expected)) throw new Error("Invalid or unconfigured cron secret");
	const remindersSent = await runReminderSweep(ctx);
	return { remindersSent, ranAt: new Date().toISOString() };
}

/** Saves the `cron-trigger` secret. Admin session required (not public). */
export async function handleAdminSettings(input: unknown, ctx: PluginContext) {
	const { cronSecret } = parseAdminSettings(input);
	await ctx.settings.set(CRON_SECRET_SETTING, cronSecret);
	return { saved: true };
}

/** Mails a newly published news entry to its confirmed subscribers, once per fan. */
export async function handleNewsPublished(event: { collection: string; content: Record<string, unknown> }, ctx: PluginContext) {
	const config = await readSettings(ctx.settings);
	if (event.collection !== config.newsCollection) return 0;
	if (!ctx.email) {
		ctx.log.warn("matchday: no email provider is configured, skipping the news fan-out");
		return 0;
	}
	const entryId = typeof event.content.id === "string" ? event.content.id : null;
	const { title, excerpt } = newsSummary(event.content);
	const secret = await unsubscribeSecret(ctx);
	let sent = 0;
	for (const subscriber of await emailSubscribersForTopic(ctx, config.newsTopic)) {
		if (entryId && !(await claimReminderSend(ctx, subscriber.fanId, entryId, "news-email"))) continue;
		try {
			const footer = await emailFooter(config, secret, subscriber.fanId, config.newsTopic);
			await ctx.email.send({ to: subscriber.email, subject: `New post: ${title}`, text: excerpt + footer });
			sent += 1;
		} catch (err) {
			ctx.log.warn("matchday: failed to send a news email", { err: String(err) });
		}
	}
	return sent;
}

/** Schedules the recurring sweep. Safe to repeat: the task is keyed by name. */
async function scheduleSweep(ctx: PluginContext): Promise<void> {
	if (!ctx.cron) return;
	await ctx.cron.schedule(SWEEP_TASK, { schedule: SWEEP_SCHEDULE });
}

// -- SandboxedPlugin default export -----------------------------------------

const plugin: SandboxedPlugin = {
	hooks: {
		"plugin:activate": async (_event, ctx) => {
			await scheduleSweep(ctx);
		},

		// Runs where the host runs plugin cron: in `astro dev`, and on Workers
		// when the site exports EmDash's scheduled() handler with a Cron
		// Trigger. The `cron-trigger` route is the fallback for other hosts.
		cron: async (event, ctx) => {
			if (event.name !== SWEEP_TASK) return;
			await runReminderSweep(ctx);
		},

		// A fan-out must never block the publish itself.
		"content:afterPublish": {
			errorPolicy: "continue",
			handler: async (event, ctx) => {
				await handleNewsPublished(event, ctx);
			},
		},
	},

	routes: {
		subscribe: { public: true, handler: async (routeCtx, ctx) => handleSubscribe(routeCtx.input, ctx) },
		verify: { public: true, handler: async (routeCtx, ctx) => handleVerify(routeCtx.input, ctx) },
		unsubscribe: { public: true, handler: async (routeCtx, ctx) => handleUnsubscribe(routeCtx.input, ctx) },
		account: { public: true, handler: async (routeCtx, ctx) => handleAccount(routeCtx.input, ctx) },
		"account/request-link": { public: true, handler: async (routeCtx, ctx) => handleRequestLink(routeCtx.input, ctx) },
		"account/update": { public: true, handler: async (routeCtx, ctx) => handleAccountUpdate(routeCtx.input, ctx) },
		"push/subscribe": { public: true, handler: async (routeCtx, ctx) => handlePushSubscribe(routeCtx.input, ctx) },
		// Public but secret-gated: called by the site's own scheduler, not a browser.
		"cron-trigger": { public: true, handler: async (routeCtx, ctx) => handleCronTrigger(routeCtx.input, ctx) },
		// Admin session required.
		"admin/settings": { handler: async (routeCtx, ctx) => handleAdminSettings(routeCtx.input, ctx) },
	},
};

export default plugin;

// Re-exported for tests.
export { isUniqueViolation, normalizeEmail };
