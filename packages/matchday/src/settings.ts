// settings.ts: the plugin's configuration, read from ctx.settings (SPEC M3, M6).
//
// This is the ONLY module that may name a site collection. Every other
// module receives collection names, topics and reminder windows from
// `readSettings()`. MS-10 is checked by tests/unit/build.test.ts, which
// greps both the sources and the built bundle for these default names.

import { isTimeZone } from "./format";

/** Defaults used when a setting has never been saved. A site created from
 * templates/club uses these names, so it needs no mapping. Keep in step
 * with `admin.settingsSchema` in emdash-plugin.jsonc. */
export const DEFAULT_SETTINGS = {
	fixturesCollection: "fixtures_results",
	eventsCollection: "events",
	newsCollection: "news",
	teamsCollection: "clubs",
	competitionsCollection: "competitions",
	topics: "squads, competitions, news, events, store_drops, membership_ticket_reminders",
	fixtureTopic: "competitions",
	eventTopic: "events",
	newsTopic: "news",
	preMatchHours: 24,
	resultWindowHours: 48,
	publishedOnly: true,
	signupPages: false,
	confirmUrl: "",
	unsubscribeUrl: "",
	preferencesUrl: "",
	timeZone: "UTC",
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;

/** Secret setting holding the shared secret for the `cron-trigger` route. */
export const CRON_SECRET_SETTING = "cronSecret";
/** KV key for the HMAC secret that signs unsubscribe codes. Generated on first use. */
export const UNSUBSCRIBE_SECRET_KV = "secret:unsubscribe";
/** Where 0.1.x stored the cron secret. Still read, so upgrades keep working. */
export const LEGACY_CRON_SECRET_KV = "settings:matchdayCronSecret";

export interface MatchdayConfig {
	fixturesCollection: string;
	/** `null` when the site switched events off by saving an empty value. */
	eventsCollection: string | null;
	/** Collection whose published entries are mailed to news subscribers. */
	newsCollection: string;
	/** Collection used to turn team references into names; `null` when switched off. */
	teamsCollection: string | null;
	/** Collection used to turn competition references into names; `null` when switched off. */
	competitionsCollection: string | null;
	/** Topic ids fans may subscribe to, in display order. */
	topics: string[];
	fixtureTopic: string;
	eventTopic: string;
	newsTopic: string;
	/** Hours before kick-off at which a pre-match reminder becomes due. */
	preMatchHours: number;
	/** Full-time results are only sent for matches that started this many hours ago or less. */
	resultWindowHours: number;
	/** Leave draft fixtures, events and news out of every send. */
	publishedOnly: boolean;
	/** The site has the club template's sign-up pages and they are open. */
	signupPages: boolean;
	/** Link templates with a `{token}` placeholder, or `null` to send the bare code. */
	confirmUrl: string | null;
	unsubscribeUrl: string | null;
	preferencesUrl: string | null;
	/** IANA time zone for dates and times in emails, such as "Europe/London". */
	timeZone: string;
	/** Problems found while reading settings; the config still works with fallbacks. */
	warnings: string[];
}

/** Minimal settings reader, so this module can be tested without EmDash. */
export interface SettingsReader {
	list(): Promise<Array<{ key: string; value: unknown }>>;
}

const COLLECTION_SLUG = /^[a-z][a-z0-9_]{0,63}$/;
const TOPIC_ID = /^[a-z][a-z0-9_]{0,39}$/;

function readCollection(raw: unknown, fallback: string, label: string, warnings: string[]): string {
	if (raw === null || raw === undefined || raw === "") return fallback;
	if (typeof raw === "string" && COLLECTION_SLUG.test(raw.trim())) return raw.trim();
	warnings.push(`${label}: "${String(raw)}" is not a valid collection slug; using "${fallback}".`);
	return fallback;
}

/**
 * An optional collection (events, teams). Never saved means the default; a
 * saved empty value means the site has no such collection, so the sweep
 * does not try to read it.
 */
function readOptionalCollection(raw: unknown, fallback: string, label: string, warnings: string[]): string | null {
	if (raw === null || raw === undefined) return fallback;
	if (typeof raw === "string" && raw.trim() === "") return null;
	return readCollection(raw, fallback, label, warnings);
}

function readTimeZone(raw: unknown, fallback: string, warnings: string[]): string {
	if (raw === null || raw === undefined) return fallback;
	if (typeof raw !== "string" || raw.trim() === "") return fallback;
	const value = raw.trim();
	if (isTimeZone(value)) return value;
	warnings.push(`timeZone: "${value}" is not a time zone name such as Europe/London; using ${fallback}.`);
	return fallback;
}

const LOCAL_HTTP = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//;

/**
 * A link template such as `https://club.example.test/confirm?token={token}`.
 * It must be https (plain http only for localhost) and contain `{token}`.
 * Empty means "send the code on its own".
 */
function readLinkTemplate(raw: unknown, label: string, warnings: string[]): string | null {
	if (raw === null || raw === undefined) return null;
	if (typeof raw !== "string" || raw.trim() === "") return null;
	const value = raw.trim();
	const okScheme = value.startsWith("https://") || LOCAL_HTTP.test(value);
	if (!okScheme || !value.includes("{token}") || /\s/.test(value) || value.length > 512) {
		warnings.push(`${label}: must be an https URL containing {token}; sending the code without a link.`);
		return null;
	}
	return value;
}

/** The club template's sign-up pages, used when `signupPages` is on. */
export const SIGNUP_PATHS = { confirm: "/reminders/confirm", unsubscribe: "/reminders/unsubscribe" } as const;

/** A link template for one of the sign-up pages, or null when the site's address is unknown. */
function signupPageLink(siteUrl: string | undefined, path: string, warnings: string[]): string | null {
	if (!siteUrl) return null;
	return readLinkTemplate(`${siteUrl.replace(/\/+$/, "")}${path}?token={token}`, "signupPages", warnings);
}

/** Fills a link template with a token, or returns null when there is no template. */
export function linkFor(template: string | null, token: string): string | null {
	return template ? template.split("{token}").join(encodeURIComponent(token)) : null;
}

function readHours(raw: unknown, fallback: number, max: number, label: string, warnings: string[]): number {
	if (raw === null || raw === undefined || raw === "") return fallback;
	const n = typeof raw === "number" ? raw : Number(raw);
	if (Number.isFinite(n) && n > 0 && n <= max) return n;
	warnings.push(`${label}: "${String(raw)}" must be a number of hours above 0 and at most ${max}; using ${fallback}.`);
	return fallback;
}

/** Parse the `topics` setting: ids separated by commas or new lines. */
export function parseTopics(raw: unknown, warnings: string[] = []): string[] {
	const text = typeof raw === "string" && raw.trim() !== "" ? raw : DEFAULT_SETTINGS.topics;
	const topics: string[] = [];
	for (const part of text.split(/[\n,]/)) {
		const id = part.trim();
		if (id === "") continue;
		if (!TOPIC_ID.test(id)) {
			warnings.push(`topics: "${id}" is not a valid topic id (lower-case letters, digits and _); ignored.`);
			continue;
		}
		if (!topics.includes(id)) topics.push(id);
	}
	if (topics.length === 0) {
		warnings.push("topics: no valid topic ids; using the defaults.");
		return parseTopics(DEFAULT_SETTINGS.topics);
	}
	return topics;
}

function readTopic(raw: unknown, fallback: string, topics: string[], label: string, warnings: string[]): string {
	const value = typeof raw === "string" && raw.trim() !== "" ? raw.trim() : fallback;
	if (!topics.includes(value)) {
		warnings.push(`${label}: "${value}" is not in the topics list, so nobody can subscribe to it.`);
	}
	return value;
}

/** Read every setting, applying defaults so a fresh install works unconfigured. */
export async function readSettings(settings: SettingsReader, siteUrl?: string): Promise<MatchdayConfig> {
	const warnings: string[] = [];
	const keys = Object.keys(DEFAULT_SETTINGS) as SettingKey[];
	// One call for all of them (budget.ts).
	const saved = new Map((await settings.list()).map(({ key, value }) => [key, value]));
	const raw = Object.fromEntries(keys.map((key) => [key, saved.get(key) ?? null])) as Record<SettingKey, unknown>;

	const topics = parseTopics(raw.topics, warnings);
	const d = DEFAULT_SETTINGS;
	const signupPages = raw.signupPages === true || raw.signupPages === "true";
	// A link the club set itself wins over the template's own pages.
	const pageLink = (path: string) => (signupPages ? signupPageLink(siteUrl, path, warnings) : null);
	return {
		fixturesCollection: readCollection(raw.fixturesCollection, d.fixturesCollection, "fixturesCollection", warnings),
		eventsCollection: readOptionalCollection(raw.eventsCollection, d.eventsCollection, "eventsCollection", warnings),
		newsCollection: readCollection(raw.newsCollection, d.newsCollection, "newsCollection", warnings),
		teamsCollection: readOptionalCollection(raw.teamsCollection, d.teamsCollection, "teamsCollection", warnings),
		competitionsCollection: readOptionalCollection(
			raw.competitionsCollection,
			d.competitionsCollection,
			"competitionsCollection",
			warnings,
		),
		topics,
		fixtureTopic: readTopic(raw.fixtureTopic, d.fixtureTopic, topics, "fixtureTopic", warnings),
		eventTopic: readTopic(raw.eventTopic, d.eventTopic, topics, "eventTopic", warnings),
		newsTopic: readTopic(raw.newsTopic, d.newsTopic, topics, "newsTopic", warnings),
		preMatchHours: readHours(raw.preMatchHours, d.preMatchHours, 168, "preMatchHours", warnings),
		resultWindowHours: readHours(raw.resultWindowHours, d.resultWindowHours, 336, "resultWindowHours", warnings),
		publishedOnly: raw.publishedOnly === null || raw.publishedOnly === undefined ? d.publishedOnly : raw.publishedOnly === true || raw.publishedOnly === "true",
		signupPages,
		confirmUrl: readLinkTemplate(raw.confirmUrl, "confirmUrl", warnings) ?? pageLink(SIGNUP_PATHS.confirm),
		unsubscribeUrl: readLinkTemplate(raw.unsubscribeUrl, "unsubscribeUrl", warnings) ?? pageLink(SIGNUP_PATHS.unsubscribe),
		preferencesUrl: readLinkTemplate(raw.preferencesUrl, "preferencesUrl", warnings),
		timeZone: readTimeZone(raw.timeZone, d.timeZone, warnings),
		warnings,
	};
}

/** What a fan sees instead of a topic id. The three topics Matchday mails have plain names. */
export function topicLabel(config: MatchdayConfig, topic: string): string {
	if (topic === config.fixtureTopic) return "match reminders and results";
	if (topic === config.newsTopic) return "club news";
	if (topic === config.eventTopic) return "club event reminders";
	return topic.replaceAll("_", " ");
}

/** The cron secret, from the secret setting or, for 0.1.x sites, from KV. */
export async function readCronSecret(
	settings: { get<T>(key: string): Promise<T | null> },
	kv: { get<T>(key: string): Promise<T | null> },
): Promise<string | null> {
	const fromSettings = await settings.get<unknown>(CRON_SECRET_SETTING);
	if (typeof fromSettings === "string" && fromSettings !== "") return fromSettings;
	const legacy = await kv.get<unknown>(LEGACY_CRON_SECRET_KV);
	return typeof legacy === "string" && legacy !== "" ? legacy : null;
}
