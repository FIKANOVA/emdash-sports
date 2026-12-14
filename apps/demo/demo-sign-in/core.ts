// core.ts: the logic of the demo's "Try the demo" sign-in, kept free of
// Astro, Cloudflare and database imports so it can be unit tested.
//
// The flow (README "Signing in"): a visitor passes a Cloudflare Turnstile
// challenge on /try-the-demo, the page POSTs the token to
// /_emdash/api/auth/demo/sign-in, and handleDemoSignIn() checks the switch,
// the CSRF header, the per-IP rate limit and the token (server-side, with
// Cloudflare's siteverify), then starts an EmDash session for the one demo
// account. It never signs anyone in as any other user, never creates or
// accepts an account with more than the Contributor role, and gives the
// session a short lifetime. The nightly reset deletes the account
// (cleanup.ts), which ends every demo session.
//
// This code exists only in apps/demo. The club starter (templates/club) does
// not contain it, and it does nothing unless DEMO_SIGN_IN is "on".

import roles from "../config/roles.json";

/** The one account visitors are signed in as (config/roles.json). */
export const DEMO_EMAIL: string = roles.demoAccount.email.toLowerCase();
export const DEMO_NAME = "Demo visitor";
/** EmDash's Contributor role: drafts only, cannot publish or delete others' entries. */
export const CONTRIBUTOR = 20;
/** MatchSheet Roles groups the account must be in. */
export const DEMO_GROUPS: readonly string[] = roles.demoAccount.groups;
/** Collections those groups may save in: the only ones the account can add entries to. */
export const DEMO_COLLECTIONS: readonly string[] = [
	...new Set(roles.groups.filter((g) => DEMO_GROUPS.includes(g.id)).flatMap((g) => g.write)),
];

/** Turnstile action the widget on /try-the-demo sends; siteverify must echo it. */
export const TURNSTILE_ACTION = "demo-sign-in";
export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Turnstile's own limit on token length. */
export const MAX_TOKEN_LENGTH = 2048;
/** Turnstile tokens live five minutes; refuse anything older. */
export const MAX_TOKEN_AGE_MS = 5 * 60 * 1000;
/** Longest request body accepted ({"token": "..."}). */
export const MAX_BODY_BYTES = 4096;
/** Demo sessions end after four hours, or at the nightly reset if sooner. */
export const SESSION_TTL_SECONDS = 4 * 60 * 60;
/** Where a signed-in visitor goes. Fixed: the route takes no return URL. */
export const ADMIN_PATH = "/_emdash/admin";
export const SIGN_IN_PATH = "/_emdash/api/auth/demo/sign-in";
export const TRY_PAGE_PATH = "/try-the-demo";

/**
 * Cloudflare's published test secret keys (always pass, always fail, token
 * already spent). Accepted only when the request comes to a local host, so a
 * deployed demo with a test secret refuses every sign-in.
 */
export const TEST_SECRET_KEYS: ReadonlySet<string> = new Set([
	"1x0000000000000000000000000000000AA",
	"2x0000000000000000000000000000000AA",
	"3x0000000000000000000000000000000AA",
]);
/** What siteverify reports as the hostname for a test secret. */
export const TEST_HOSTNAME = "example.com";

// -- Configuration -------------------------------------------------------------

export interface DemoSignInConfig {
	/** DEMO_SIGN_IN === "on". Anything else turns the whole feature off. */
	enabled: boolean;
	/** Public Turnstile site key (wrangler.jsonc vars). */
	siteKey: string | null;
	/** Turnstile secret key (`wrangler secret put TURNSTILE_SECRET_KEY`). */
	secret: string | null;
	/** Hostnames the widget may run on (TURNSTILE_HOSTNAMES, comma-separated). */
	hostnames: string[];
}

function nonEmpty(value: unknown): string | null {
	return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function readConfig(env: Record<string, unknown>): DemoSignInConfig {
	return {
		enabled: env.DEMO_SIGN_IN === "on",
		siteKey: nonEmpty(env.TURNSTILE_SITE_KEY),
		secret: nonEmpty(env.TURNSTILE_SECRET_KEY),
		hostnames: (nonEmpty(env.TURNSTILE_HOSTNAMES) ?? "")
			.split(",")
			.map((h) => h.trim().toLowerCase())
			.filter(Boolean),
	};
}

export function isTestSecret(secret: string): boolean {
	return TEST_SECRET_KEYS.has(secret);
}

export function isLocalHost(hostname: string): boolean {
	const h = hostname.toLowerCase();
	return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || h.endsWith(".localhost");
}

// -- Turnstile -----------------------------------------------------------------

export type Outcome = { ok: true } | { ok: false; reason: string };

interface SiteverifyResponse {
	success?: unknown;
	hostname?: unknown;
	action?: unknown;
	challenge_ts?: unknown;
	"error-codes"?: unknown;
}

export interface VerifyInput {
	token: unknown;
	secret: string;
	remoteIp: string | null;
	/** Hostname the sign-in request came to, to confine test secrets to local hosts. */
	requestHostname: string;
	expectedHostnames: string[];
	fetch: typeof fetch;
	now: number;
}

/**
 * Check a Turnstile token with Cloudflare's siteverify API. Tokens are
 * single-use, so a replayed token fails there ("timeout-or-duplicate"); on
 * top of `success` this checks the hostname, the action and the token's age.
 */
export async function verifyTurnstile(input: VerifyInput): Promise<Outcome> {
	const { token, secret } = input;
	if (typeof token !== "string" || token === "") return { ok: false, reason: "missing token" };
	if (token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: "token too long" };
	const testMode = isTestSecret(secret);
	if (testMode && !isLocalHost(input.requestHostname)) {
		return { ok: false, reason: "Turnstile test secret used on a public host" };
	}
	if (!testMode && input.expectedHostnames.length === 0) {
		return { ok: false, reason: "TURNSTILE_HOSTNAMES is not set" };
	}

	const body = new URLSearchParams({ secret, response: token });
	if (input.remoteIp) body.set("remoteip", input.remoteIp);
	let result: SiteverifyResponse;
	try {
		const response = await input.fetch(SITEVERIFY_URL, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body,
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) return { ok: false, reason: `siteverify answered ${response.status}` };
		result = (await response.json()) as SiteverifyResponse;
	} catch (error) {
		return { ok: false, reason: `siteverify failed: ${error instanceof Error ? error.name : "error"}` };
	}

	if (result.success !== true) {
		const codes = Array.isArray(result["error-codes"]) ? result["error-codes"].join(",") : "none";
		return { ok: false, reason: `challenge not passed (${codes})` };
	}
	const hostname = typeof result.hostname === "string" ? result.hostname.toLowerCase() : "";
	if (testMode) {
		// Test secrets always report example.com and no action.
		if (hostname !== TEST_HOSTNAME) return { ok: false, reason: "unexpected hostname" };
	} else {
		if (!input.expectedHostnames.includes(hostname)) return { ok: false, reason: "unexpected hostname" };
		if (result.action !== TURNSTILE_ACTION) return { ok: false, reason: "unexpected action" };
	}
	const issued = typeof result.challenge_ts === "string" ? Date.parse(result.challenge_ts) : Number.NaN;
	if (!Number.isFinite(issued)) return { ok: false, reason: "no challenge time" };
	if (input.now - issued > MAX_TOKEN_AGE_MS) return { ok: false, reason: "token too old" };
	return { ok: true };
}

// -- Rate limiting -------------------------------------------------------------

/** The Workers rate limiting binding (wrangler.jsonc `ratelimits`). */
export interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * The rate-limit bucket for a client address. IPv4 addresses count one by
 * one; IPv6 addresses count by their /64 network, because one connection
 * usually holds a whole /64 and could otherwise rotate addresses freely.
 */
export function rateLimitKey(ip: string | null): string {
	const address = (ip ?? "").trim().toLowerCase();
	if (!address.includes(":")) return `demo-sign-in:${address || "unknown"}`;
	const [head = "", tail] = address.split("::", 2);
	const front = head ? head.split(":") : [];
	const back = tail === undefined ? [] : tail.split(":").filter(Boolean);
	const groups = tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
	const prefix = groups
		.slice(0, 4)
		.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? g.replace(/^0+(?=.)/, "") : "x"))
		.join(":");
	return `demo-sign-in:${prefix}::/64`;
}

/** True when this IP may try again. No binding means no sign-ins (fail closed). */
export async function withinRateLimit(limiter: RateLimiter | undefined, ip: string | null): Promise<boolean> {
	if (!limiter) return false;
	try {
		const { success } = await limiter.limit({ key: rateLimitKey(ip) });
		return success;
	} catch {
		return false;
	}
}

// -- The demo account ----------------------------------------------------------

export interface DemoUser {
	id: string;
	email: string;
	role: number;
	disabled: boolean;
}

/** Database access for the demo account; store.ts implements it with EmDash's Kysely. */
export interface UserStore {
	/** The user with DEMO_EMAIL, if any. Never looks anyone else up. */
	findDemoUser(): Promise<DemoUser | null>;
	/** Insert the demo user as a Contributor. Throws if the email is taken. */
	createDemoUser(id: string): Promise<void>;
	touchLogin(id: string): Promise<void>;
}

/** Refuse any record that is not exactly the enabled Contributor demo account. */
export function checkDemoUser(user: DemoUser): Outcome {
	if (user.email.toLowerCase() !== DEMO_EMAIL) return { ok: false, reason: "not the demo account" };
	if (user.role !== CONTRIBUTOR) {
		return { ok: false, reason: `demo account has role ${user.role}, expected ${CONTRIBUTOR} (Contributor)` };
	}
	if (user.disabled) return { ok: false, reason: "demo account is disabled" };
	return { ok: true };
}

export type DemoUserResult = { ok: true; user: DemoUser } | { ok: false; reason: string };

/** Find the demo account, creating it as a Contributor on first use. */
export async function ensureDemoUser(store: UserStore, newId: () => string): Promise<DemoUserResult> {
	let user = await store.findDemoUser();
	if (!user) {
		try {
			await store.createDemoUser(newId());
		} catch {
			// Most likely a concurrent first sign-in created it; read it back.
		}
		user = await store.findDemoUser();
		if (!user) return { ok: false, reason: "could not create the demo account" };
	}
	const check = checkDemoUser(user);
	return check.ok ? { ok: true, user } : check;
}

// -- MatchSheet Roles ----------------------------------------------------------

type PluginResult = { success: boolean; data?: unknown; error?: { message?: string } };

/** EmDash's runtime.handlePluginApiRoute, narrowed to what this file uses. */
export interface PluginRoutes {
	handlePluginApiRoute(pluginId: string, method: string, path: string, request: Request): Promise<PluginResult>;
}

function rolesRequest(path: string, body: unknown): Request {
	return new Request(`https://demo.internal/_emdash/api/plugins/roles/${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

async function callRoles(plugins: PluginRoutes, path: string, body: unknown): Promise<PluginResult> {
	return plugins.handlePluginApiRoute("roles", "POST", path, rolesRequest(path, body));
}

function errorOf(result: PluginResult): string {
	return result.error?.message ?? "failed without a message";
}

/**
 * Put the demo account in its MatchSheet Roles groups, creating a group from
 * config/roles.json if it is missing (a fresh deploy). Called from server
 * code, so it goes straight to the plugin's routes. Returns an error message,
 * or null when done.
 */
export async function ensureDemoGroups(plugins: PluginRoutes, userId: string): Promise<string | null> {
	const listed = await callRoles(plugins, "groups/list", {});
	if (!listed.success) return `roles groups/list: ${errorOf(listed)}`;
	const data = listed.data as { groups?: Array<{ id?: unknown }> } | undefined;
	const existing = new Set((data?.groups ?? []).map((g) => g.id));
	for (const groupId of DEMO_GROUPS) {
		if (!existing.has(groupId)) {
			const group = roles.groups.find((g) => g.id === groupId);
			if (!group) return `group ${groupId} is not defined in config/roles.json`;
			const saved = await callRoles(plugins, "groups/save", group);
			if (!saved.success) return `roles groups/save: ${errorOf(saved)}`;
		}
		const assigned = await callRoles(plugins, "assignments/save", { userId, groupId });
		if (!assigned.success) return `roles assignments/save: ${errorOf(assigned)}`;
	}
	return null;
}

/** Remove the demo account from its groups (nightly reset). */
export async function removeDemoAssignments(plugins: PluginRoutes, userId: string): Promise<string | null> {
	for (const groupId of DEMO_GROUPS) {
		const result = await callRoles(plugins, "assignments/delete", { userId, groupId });
		if (!result.success) return `roles assignments/delete: ${errorOf(result)}`;
	}
	return null;
}

// -- Paths the demo account may not use ----------------------------------------

/**
 * What guard.ts refuses for the demo account, whatever the method:
 * - every other way to get a session or sign-in link (handover, magic
 *   links, invites, sign-up, passkeys, API tokens, OAuth and device
 *   authorisation, MCP), so the four-hour sign-in route is the only one;
 * - editorial threads and comments, which can mention staff and volunteers,
 *   and public comments;
 * - replacing a media file and importing from media providers, which
 *   would get round the upload checks.
 */
const BLOCKED_PREFIXES = [
	"/_emdash/api/auth/handover",
	"/_emdash/api/auth/magic-link",
	"/_emdash/api/auth/invite",
	"/_emdash/api/auth/signup",
	"/_emdash/api/auth/oauth",
	"/_emdash/api/auth/passkey/register",
	"/_emdash/api/admin/api-tokens",
	"/_emdash/api/oauth",
	"/_emdash/oauth",
	"/_emdash/api/mcp",
	"/_emdash/api/comments",
	"/_emdash/visual-editing/comments",
	"/_emdash/api/media/providers",
];
const BLOCKED_PATTERNS = [
	/^\/_emdash\/api\/content\/[^/]+\/[^/]+\/threads(?:[/-]|$)/,
	/^\/_emdash\/api\/media\/[^/]+\/replace\/?$/,
];

export function isBlockedForDemo(pathname: string): boolean {
	const path = pathname.toLowerCase();
	return (
		BLOCKED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}-`)) ||
		BLOCKED_PATTERNS.some((re) => re.test(path))
	);
}

/**
 * Session key the sign-in route sets next to EmDash's `user`, with the same
 * lifetime. guard.ts signs the demo account out of any session without it,
 * so a session made any other way (a handover or magic link, say) is
 * useless.
 */
export const DEMO_MARKER_KEY = "demoSignInAt";

export function hasValidMarker(value: unknown, now: number): boolean {
	return typeof value === "number" && Number.isFinite(value) && value <= now && now - value < SESSION_TTL_SECONDS * 1000;
}

// -- The sign-in route -----------------------------------------------------------

export interface DemoSession {
	regenerate(): Promise<void>;
	set(key: "user", value: { id: string }, options: { ttl: number }): void;
	set(key: typeof DEMO_MARKER_KEY, value: number, options: { ttl: number }): void;
}

export interface SignInDeps {
	config: DemoSignInConfig;
	request: Request;
	url: URL;
	clientIp: string | null;
	limiter: RateLimiter | undefined;
	fetch: typeof fetch;
	users: UserStore;
	plugins: PluginRoutes;
	session: DemoSession | undefined;
	now: () => number;
	newId: () => string;
	log: (message: string) => void;
}

/** The same JSON shape as EmDash's apiError / apiSuccess. */
function jsonError(status: number, code: string, message: string): Response {
	return Response.json(
		{ error: { code, message } },
		{ status, headers: { "Cache-Control": "no-store" } },
	);
}

/**
 * Read a request body, giving up past `max` bytes however it is sent
 * (Content-Length or chunked). Returns null when it is too long.
 */
export async function readLimited(request: Request, max: number): Promise<string | null> {
	const declared = Number(request.headers.get("Content-Length") ?? "0");
	if (Number.isFinite(declared) && declared > max) return null;
	if (!request.body) return "";
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > max) {
			await reader.cancel().catch(() => {});
			return null;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
}

async function readToken(request: Request): Promise<unknown> {
	const text = await readLimited(request, MAX_BODY_BYTES);
	if (text === null) return undefined;
	try {
		const body: unknown = JSON.parse(text);
		return typeof body === "object" && body !== null ? (body as { token?: unknown }).token : undefined;
	} catch {
		return undefined;
	}
}

export async function handleDemoSignIn(deps: SignInDeps): Promise<Response> {
	const { config, request } = deps;
	// Off unless switched on: the route behaves as if it did not exist.
	if (!config.enabled) return jsonError(404, "NOT_FOUND", "Not found");

	// CSRF, as EmDash's own state-changing API routes do it: a custom header
	// a cross-site form cannot send. EmDash's middleware has already checked
	// the Origin header for this public route. This also stops login CSRF
	// (another site signing a visitor in as the demo account).
	if (request.headers.get("X-EmDash-Request") !== "1") {
		return jsonError(403, "CSRF_REJECTED", "Missing required header");
	}
	if (!config.secret || !config.siteKey) {
		deps.log("refused: Turnstile keys are not configured");
		return jsonError(503, "NOT_CONFIGURED", "Demo sign-in is not configured");
	}
	if (!deps.session) return jsonError(500, "SESSION_UNAVAILABLE", "Sessions are not available");

	if (!(await withinRateLimit(deps.limiter, deps.clientIp))) {
		deps.log("refused: rate limited");
		return jsonError(429, "RATE_LIMITED", "Too many sign-in attempts. Wait a minute and try again.");
	}

	const verified = await verifyTurnstile({
		token: await readToken(request),
		secret: config.secret,
		remoteIp: deps.clientIp,
		requestHostname: deps.url.hostname,
		expectedHostnames: config.hostnames,
		fetch: deps.fetch,
		now: deps.now(),
	});
	if (!verified.ok) {
		deps.log(`refused: ${verified.reason}`);
		return jsonError(403, "TURNSTILE_FAILED", "The challenge could not be verified. Try again.");
	}

	const account = await ensureDemoUser(deps.users, deps.newId);
	if (!account.ok) {
		deps.log(`refused: ${account.reason}`);
		return jsonError(409, "DEMO_ACCOUNT_UNAVAILABLE", "The demo account is not available right now.");
	}

	const groups = await ensureDemoGroups(deps.plugins, account.user.id);
	if (groups) {
		deps.log(`refused: ${groups}`);
		return jsonError(503, "DEMO_ACCOUNT_UNAVAILABLE", "The demo account is not available right now.");
	}

	// What EmDash's startUserSession does, with a short lifetime on the key:
	// a new session id (so a planted cookie cannot share the session), then
	// the user id under EmDash's `user` session key.
	await deps.users.touchLogin(account.user.id);
	await deps.session.regenerate();
	deps.session.set("user", { id: account.user.id }, { ttl: SESSION_TTL_SECONDS });
	deps.session.set(DEMO_MARKER_KEY, deps.now(), { ttl: SESSION_TTL_SECONDS });
	deps.log("signed in a visitor as the demo account");
	return Response.json(
		{ success: true, data: { redirect: ADMIN_PATH } },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
