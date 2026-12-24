// Test helpers: an in-memory PluginContext with the storage collections,
// unique indexes, settings, KV, content and email that matchday uses.
// All clubs, people and addresses are fictional.

import type { PluginContext } from "emdash/plugin";
import { MAX_CALLS } from "../../src/budget";
import type { ContentRow } from "../../src/content";
import { runReminderSweep, SWEEP_STATE_KV, type SweepState } from "../../src/reminders";

export const CLUBS = {
	riverside: "Riverside RFC",
	hillcrest: "Hillcrest Hawks",
	lakeside: "Lakeside Lions",
	northgate: "Northgate Nomads",
} as const;

/** Unique indexes per collection, as declared in emdash-plugin.jsonc. */
const UNIQUE: Record<string, string[]> = {
	fans: ["email"],
	subscriptions: ["subKey"],
	push_subscriptions: ["endpoint"],
	reminder_sends: ["sendKey"],
};

/** A stored value against a `where` value: equality, or `{ in: [...] }`. */
function matches(value: unknown, wanted: unknown): boolean {
	const list = (wanted as { in?: unknown[] } | null)?.in;
	return Array.isArray(list) ? list.includes(value) : value === wanted;
}

export class MemoryCollection<T extends Record<string, unknown>> {
	readonly rows = new Map<string, T>();
	constructor(private readonly unique: string[] = []) {}

	async get(id: string): Promise<T | null> {
		return this.rows.get(id) ?? null;
	}
	async exists(id: string): Promise<boolean> {
		return this.rows.has(id);
	}
	async put(id: string, data: T): Promise<void> {
		for (const field of this.unique) {
			for (const [otherId, row] of this.rows) {
				if (otherId !== id && row[field] === data[field]) throw new Error(`UNIQUE constraint failed: ${field}`);
			}
		}
		this.rows.set(id, structuredClone(data));
	}
	async delete(id: string): Promise<boolean> {
		return this.rows.delete(id);
	}
	async getMany(ids: string[]): Promise<Map<string, T>> {
		const out = new Map<string, T>();
		for (const id of ids) {
			const row = this.rows.get(id);
			if (row) out.set(id, row);
		}
		return out;
	}
	async deleteMany(ids: string[]): Promise<number> {
		return ids.filter((id) => this.rows.delete(id)).length;
	}
	/** All or nothing, as EmDash writes them. */
	async putMany(items: Array<{ id: string; data: T }>): Promise<void> {
		const before = new Map(this.rows);
		try {
			for (const { id, data } of items) await this.put(id, data);
		} catch (err) {
			this.rows.clear();
			for (const [id, row] of before) this.rows.set(id, row);
			throw err;
		}
	}
	/** At most 100 rows a page, oldest first unless ordered, as EmDash does. */
	async query(options: { where?: Record<string, unknown>; orderBy?: Record<string, "asc" | "desc">; limit?: number; cursor?: string } = {}) {
		const all = [...this.rows.entries()]
			.filter(([, row]) => Object.entries(options.where ?? {}).every(([k, v]) => matches(row[k], v)))
			.map(([id, data]) => ({ id, data }));
		for (const [field, direction] of Object.entries(options.orderBy ?? {})) {
			all.sort((a, b) => String(a.data[field]).localeCompare(String(b.data[field])) * (direction === "desc" ? -1 : 1));
		}
		const start = options.cursor ? Number(options.cursor) : 0;
		const limit = Math.min(options.limit ?? 50, 100);
		const items = all.slice(start, start + limit);
		const hasMore = start + limit < all.length;
		return { items, hasMore, cursor: hasMore ? String(start + limit) : undefined };
	}
	async count(where?: Record<string, unknown>): Promise<number> {
		return [...this.rows.values()].filter((row) => Object.entries(where ?? {}).every(([k, v]) => row[k] === v)).length;
	}
	values(): T[] {
		return [...this.rows.values()];
	}
}

export interface SentEmail {
	to: string;
	subject: string;
	text: string;
}

export interface FakeOptions {
	content?: Record<string, ContentRow[]>;
	settings?: Record<string, unknown>;
	kv?: Record<string, unknown>;
	/** Called before each send; throw to act as a provider that refuses the email. */
	onSend?: (message: SentEmail) => void;
	/** Leave out ctx.email, as when no provider is configured. */
	noEmail?: boolean;
	/** Largest page the fake content reader returns, like EmDash's limit clamp. */
	pageMax?: number;
}

export interface Fake {
	ctx: PluginContext;
	sent: SentEmail[];
	storage: Record<string, MemoryCollection<Record<string, unknown>>>;
	settings: Map<string, unknown>;
	kv: Map<string, unknown>;
	warnings: string[];
	contentCalls: string[];
}

export function fakeCtx(options: FakeOptions = {}): Fake {
	const sent: SentEmail[] = [];
	const warnings: string[] = [];
	const contentCalls: string[] = [];
	const storage: Fake["storage"] = {};
	for (const name of ["fans", "subscriptions", "consent_log", "verification_tokens", "push_subscriptions", "reminder_sends"]) {
		storage[name] = new MemoryCollection(UNIQUE[name] ?? []);
	}
	const settings = new Map<string, unknown>(Object.entries(options.settings ?? {}));
	const kv = new Map<string, unknown>(Object.entries(options.kv ?? {}));
	const content = options.content ?? {};
	const pageMax = options.pageMax ?? 100;

	const ctx = {
		plugin: { id: "matchday", version: "0.2.0" },
		storage,
		kv: {
			get: async (key: string) => kv.get(key) ?? null,
			set: async (key: string, value: unknown) => void kv.set(key, value),
			delete: async (key: string) => kv.delete(key),
			list: async (prefix = "") => [...kv.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value })),
		},
		settings: {
			get: async (key: string) => settings.get(key) ?? null,
			set: async (key: string, value: unknown) => void settings.set(key, value),
			delete: async (key: string) => settings.delete(key),
			list: async () => [...settings.entries()].map(([key, value]) => ({ key, value })),
		},
		content: {
			async get(collection: string, id: string) {
				return content[collection]?.find((r) => r.id === id) ?? null;
			},
			async list(collection: string, opts: { limit?: number; cursor?: string; where?: Record<string, { gte: string; lte: string }> } = {}) {
				contentCalls.push(collection);
				const all = content[collection];
				if (!all) throw new Error(`Collection "${collection}" does not exist`);
				const rows = all.filter((r) => Object.entries(opts.where ?? {}).every(([k, v]) => String(r.data[k]) >= v.gte && String(r.data[k]) <= v.lte));
				const start = opts.cursor ? Number(opts.cursor) : 0;
				const limit = Math.min(opts.limit ?? 50, pageMax);
				const items = rows.slice(start, start + limit);
				const hasMore = start + limit < rows.length;
				return { items, hasMore, cursor: hasMore ? String(start + limit) : undefined };
			},
		},
		email: options.noEmail
			? undefined
			: {
					async send(message: SentEmail) {
						options.onSend?.(message);
						sent.push({ to: message.to, subject: message.subject, text: message.text });
					},
				},
		log: {
			debug: () => {},
			info: () => {},
			warn: (message: string, data?: unknown) => void warnings.push(data ? `${message} ${JSON.stringify(data)}` : message),
			error: (message: string) => void warnings.push(message),
		},
		site: { name: "Riverside RFC", url: "https://riverside.example", locale: "en" },
		url: (path: string) => `https://riverside.example${path}`,
		cron: { schedule: async () => {}, cancel: async () => {}, list: async () => [] },
	};
	// The fake implements only the parts of PluginContext matchday calls.
	return { ctx: ctx as unknown as PluginContext, sent, storage, settings, kv, warnings, contentCalls };
}

let seq = 0;
export function row(data: Record<string, unknown>, status = "published", updatedAt?: string): ContentRow {
	seq += 1;
	return { id: `entry-${seq}`, slug: null, status, data, updatedAt };
}

export function hoursFromNow(hours: number, now = Date.now()): string {
	return new Date(now + hours * 60 * 60 * 1000).toISOString();
}

/** Emails other than the double opt-in confirmation sent during set-up. */
export function reminders(sent: SentEmail[]): SentEmail[] {
	return sent.filter((m) => m.subject !== "Confirm your subscription");
}

/** The code in an email: the `Code:` line, or the `token` in a link. */
export function codeIn(text: string): string {
	const match = /(?:^|\n)(?:Unsubscribe code|Code): (\S+)/.exec(text) ?? /[?&]token=([^&\s]+)/.exec(text);
	if (!match) throw new Error(`No code in email: ${text}`);
	return decodeURIComponent(match[1]!);
}

/** The most recent email to an address, optionally with a given subject. */
export function lastMailTo(sent: SentEmail[], to: string, subject?: string): SentEmail {
	const found = sent.filter((m) => m.to === to && (subject === undefined || m.subject === subject)).at(-1);
	if (!found) throw new Error(`No email to ${to}${subject ? ` with subject "${subject}"` : ""}`);
	return found;
}

/** Subscribes an address and confirms it with the code from the confirmation email. Returns the fan id. */
export async function subscribeAndConfirm(
	fake: Pick<Fake, "ctx" | "sent" | "storage">,
	email: string,
	topics: string[],
	channels: string[] = ["email"],
): Promise<string> {
	const { handleSubscribe, handleVerify } = await import("../../src/plugin");
	await handleSubscribe({ email, topics, channels }, fake.ctx);
	const mail = lastMailTo(fake.sent, email.trim().toLowerCase(), "Confirm your subscription");
	await handleVerify({ token: codeIn(mail.text) }, fake.ctx);
	return fanIdOf(fake, email);
}

/** The stored fan id for an address. */
export function fanIdOf(fake: Pick<Fake, "storage">, email: string): string {
	const normalised = email.trim().toLowerCase();
	const fan = fake.storage.fans!.values().find((r) => r.email === normalised);
	if (!fan) throw new Error(`No fan for ${email}`);
	return String(fan.id);
}

/**
 * The context as one run on Cloudflare sees it: the call after EmDash's limit
 * throws, whatever the plugin itself counted.
 */
export function limited(ctx: PluginContext): PluginContext {
	let calls = 0;
	const guard = <T extends object>(group: T): T =>
		new Proxy(group, {
			get(target, name) {
				const value: unknown = Reflect.get(target, name);
				if (typeof value !== "function") return value;
				return (...args: unknown[]) => {
					calls += 1;
					if (calls > MAX_CALLS) throw new Error("Too many subrequests by single Worker invocation.");
					return value.apply(target, args) as unknown;
				};
			},
		});
	const { storage, kv, settings, content, email, cron, log } = ctx as unknown as Record<string, object | undefined>;
	const wrap = (group: object | undefined) => (group ? guard(group) : undefined);
	return {
		...ctx,
		storage: Object.fromEntries(Object.entries(storage ?? {}).map(([name, collection]) => [name, guard(collection as object)])),
		kv: wrap(kv),
		settings: wrap(settings),
		content: wrap(content),
		email: wrap(email),
		cron: wrap(cron),
		log: wrap(log),
	} as unknown as PluginContext;
}

/** A whole sweep: as many limited runs as it takes, as the cron task does minute by minute. */
export async function fullSweep(ctx: PluginContext, now: number = Date.now()): Promise<number> {
	let sent = 0;
	for (let runs = 1; ; runs += 1) {
		if (runs > 200) throw new Error("the sweep never finished");
		sent += await runReminderSweep(limited(ctx), now);
		const state = await ctx.kv.get<SweepState>(SWEEP_STATE_KV);
		if (!state?.queue || Date.parse(state.nextAt) > now) return sent;
	}
}
